import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron as electron, expect, test } from '@playwright/test';

/** Workflow 33 (L3.5, L3.6, design §8): a reminder fires, and closing keeps Katha in the tray. */
test('reminders: a due reminder reaches the centre, and closing the window keeps Katha running', async () => {
  test.setTimeout(150_000);
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'projectforge-e2e-'));
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) if (value !== undefined) env[key] = value;
  env['PROJECTFORGE_DATA_DIR'] = dataDir;
  // The tray is what is tested here, so closing must not quit.
  delete env['PROJECTFORGE_QUIT_ON_CLOSE'];
  delete env['ELECTRON_RENDERER_URL'];
  delete env['ELECTRON_RUN_AS_NODE'];
  const app = await electron.launch({ args: ['.'], env });
  try {
    const page = await app.firstWindow();
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.getByLabel('Profile name').fill('Work');
    await page.getByRole('button', { name: 'Create profile' }).click();

    // A reminder two minutes ago: within ten minutes, so it fires as a reminder, not as missed.
    const moment = new Date(Date.now() - 2 * 60_000);
    const pad = (n: number) => String(n).padStart(2, '0');
    const day = `${moment.getFullYear()}-${pad(moment.getMonth() + 1)}-${pad(moment.getDate())}`;
    const time = `${pad(moment.getHours())}:${pad(moment.getMinutes())}`;
    await page.evaluate((dueDate) => window.api.tasks.create({ title: 'Pay rent', dueDate }), day);
    await page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('button', { name: 'Inbox' })
      .click();
    await page.getByText('Pay rent').click();
    const details = page.getByRole('complementary', { name: 'Task details' });
    const reminders = details.getByRole('group', { name: 'Reminders' });
    await reminders.getByRole('button', { name: 'Add reminder' }).click();
    await reminders.getByLabel('Time').fill(time);
    await reminders.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(reminders.getByText(`On the day at ${time}`)).toBeVisible();
    await page.keyboard.press('Escape');

    // The check runs every 30 seconds, and the bell refreshes as often.
    const bell = page.getByRole('button', { name: 'Notifications, 1 unread' });
    await expect(bell).toBeVisible({ timeout: 75_000 });
    await bell.click();
    const centre = page.getByRole('dialog', { name: 'Notifications' });
    await expect(
      centre.getByRole('button', { name: /Pay rent.*Due today in Inbox/ }),
    ).toBeVisible();
    await centre.getByRole('button', { name: /Pay rent/ }).click();
    await expect(details.getByLabel('Title', { exact: true })).toHaveValue('Pay rent');
    await expect(page.getByRole('button', { name: 'Notifications', exact: true })).toBeVisible();

    // Closing hides the window; the app keeps running.
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.close());
    await expect
      .poll(() =>
        app.evaluate(({ BrowserWindow }) =>
          BrowserWindow.getAllWindows().map((w) => ({
            visible: w.isVisible(),
            alive: !w.isDestroyed(),
          })),
        ),
      )
      .toEqual([{ visible: false, alive: true }]);

    // Quit Katha ends it.
    const closed = app.waitForEvent('close');
    // The app ends before the call can answer.
    void page.evaluate(() => window.api.app.quit()).catch(() => undefined);
    await closed;
  } finally {
    await app.close().catch(() => undefined);
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});
