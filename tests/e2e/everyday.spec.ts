import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  _electron as electron,
  expect,
  test,
  type ElectronApplication,
  type Page,
} from '@playwright/test';

/** Everyday fixes (ADR-0030) that need real layout, real keys, or the real clipboard. */
let dataDir: string;
let dialogDir: string;
let app: ElectronApplication;
let page: Page;

const details = () => page.getByRole('complementary', { name: 'Task details' });

/** A local date as YYYY-MM-DD, some days from today. */
function localDate(days = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

test.beforeEach(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'projectforge-e2e-'));
  dialogDir = fs.mkdtempSync(path.join(os.tmpdir(), 'projectforge-dialogs-'));
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) if (value !== undefined) env[key] = value;
  env['PROJECTFORGE_DATA_DIR'] = dataDir;
  env['PROJECTFORGE_TEST_DIALOG_DIR'] = dialogDir;
  delete env['ELECTRON_RENDERER_URL'];
  delete env['ELECTRON_RUN_AS_NODE'];
  app = await electron.launch({ args: ['.'], env });
  page = await app.firstWindow();
  await page.setViewportSize({ width: 1280, height: 600 });
  await page.getByLabel('Profile name').fill('Work');
  await page.getByRole('button', { name: 'Create profile' }).click();
  await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible();
});

test.afterEach(async () => {
  await app.close().catch(() => undefined);
  fs.rmSync(dataDir, { recursive: true, force: true });
  fs.rmSync(dialogDir, { recursive: true, force: true });
});

async function addProjectWithTasks() {
  await page.evaluate(async () => {
    const project = await window.api.projects.create({ name: 'Website' });
    if (!project.ok) throw new Error(project.error.message);
    const projectId = project.data.id;
    await window.api.tasks.create({ title: 'Fix header', projectId, priority: 'high' });
    await window.api.tasks.create({ title: 'Fix footer', projectId });
  });
  await page.getByRole('navigation', { name: 'Main' }).getByText('My tasks').click();
  await expect(page.getByText('Fix header')).toBeVisible();
}

test('typing a due date saves the date that was typed, with no error on the way', async () => {
  await addProjectWithTasks();
  await page.getByText('Fix header').click();
  const due = details().getByLabel('Due date');
  // The order of day and month follows the computer's region; 11/11 is the same in both.
  await due.click({ position: { x: 14, y: 14 } });
  await due.press('Home');
  await page.keyboard.type('11112031', { delay: 30 });
  await expect(due).toHaveValue('2031-11-11');
  await expect(page.getByText('This date does not exist.')).toHaveCount(0);
  await due.press('Enter');
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const list = await window.api.tasks.list({ text: 'header' });
        return list.ok ? list.data[0]?.dueDate : null;
      }),
    )
    .toBe('2031-11-11');

  await details().getByLabel('Due in (days)').fill('5');
  await details().getByLabel('Due in (days)').press('Enter');
  await expect(due).toHaveValue(localDate(5));
});

test('the task details header stays in view while its content scrolls', async () => {
  await addProjectWithTasks();
  await page.getByText('Fix header').click();
  await expect(details().getByRole('button', { name: 'Move to trash' })).toBeAttached();
  await details().evaluate((panel) => panel.scrollTo(0, panel.scrollHeight));
  expect(await details().evaluate((panel) => panel.scrollTop)).toBeGreaterThan(50);
  await expect(details().getByText('Task details', { exact: true })).toBeInViewport({ ratio: 1 });
  // Clicking it proves nothing scrolls over it.
  await details().getByRole('button', { name: 'Close task details' }).click();
  await expect(details()).toHaveCount(0);
});

test('clicking anywhere on a task or project row opens it', async () => {
  await addProjectWithTasks();
  const row = page.getByRole('main').getByRole('listitem').filter({ hasText: 'Fix header' });
  const box = (await row.boundingBox())!;
  // The far right, where the priority is, and then just inside the bottom edge.
  await page.mouse.click(box.x + box.width - 6, box.y + box.height / 2);
  await expect(details()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(details()).toHaveCount(0);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height - 2);
  await expect(details()).toBeVisible();
  await page.keyboard.press('Escape');

  // The checkbox still only completes.
  await row.getByRole('checkbox', { name: 'Done: Fix header' }).click();
  await expect(page.getByText('Fix header')).toHaveCount(0);
  await expect(details()).toHaveCount(0);

  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('button', { name: 'Projects', exact: true })
    .click();
  const project = page.getByRole('main').getByRole('listitem').filter({ hasText: 'Website' });
  const size = (await project.boundingBox())!;
  await page.mouse.click(size.x + size.width - 6, size.y + size.height / 2);
  await expect(page.getByRole('heading', { name: 'Website', level: 1 })).toBeVisible();
});

test('chosen tasks are copied as Markdown', async () => {
  await addProjectWithTasks();
  // The computer's own clipboard is put back afterwards.
  const before = await app.evaluate(({ clipboard }) => clipboard.readText());
  try {
    await page.getByRole('button', { name: 'Select tasks' }).click();
    const row = page.getByRole('main').getByRole('listitem').filter({ hasText: 'Fix header' });
    const box = (await row.boundingBox())!;
    await page.mouse.click(box.x + box.width - 6, box.y + box.height / 2);
    await expect(page.getByText('1 task selected')).toBeVisible();
    await page.getByRole('button', { name: 'Copy as Markdown' }).click();
    await expect(page.getByText('1 task copied as Markdown.')).toBeVisible();
    expect(await app.evaluate(({ clipboard }) => clipboard.readText())).toBe(
      '## Website\n\n### Fix header\n\n- Status: To do\n- Priority: High\n',
    );
  } finally {
    await app.evaluate(({ clipboard }, text) => clipboard.writeText(text), before);
  }
});

test('a backup without a password is saved after a warning, and restores', async () => {
  await addProjectWithTasks();
  await page.keyboard.press('Control+,');
  await page.getByRole('button', { name: 'Create backup…' }).click();
  await page.getByRole('button', { name: 'Choose where to save…' }).click();
  await page.getByRole('button', { name: 'Save without a password' }).click();
  await expect(page.getByText(/Backup saved and verified/)).toBeVisible({ timeout: 30_000 });

  await page.getByRole('button', { name: 'Restore from a backup…' }).click();
  const restore = page.getByRole('dialog', { name: 'Restore from a backup' });
  await expect(restore.getByText('This backup has no password.')).toBeVisible();
  await restore.getByRole('button', { name: 'Check backup' }).click();
  await restore.getByRole('button', { name: 'Restore as new profile' }).click();
  await expect(page.getByText('Restored as the profile “Work (restored)”.')).toBeVisible({
    timeout: 30_000,
  });
});

test('Open at startup is in Settings, and off in a development build', async () => {
  await page.keyboard.press('Control+,');
  const startup = page.getByRole('switch', { name: 'Open Katha when Windows starts' });
  await expect(startup).toBeDisabled();
  await expect(startup).not.toBeChecked();
});
