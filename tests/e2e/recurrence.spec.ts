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

/** Workflow 32: recurring tasks (ADR-0028, L3.1–L3.4, L6.11). */

const running: ElectronApplication[] = [];

async function launch(dataDir: string) {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) if (value !== undefined) env[key] = value;
  env['PROJECTFORGE_DATA_DIR'] = dataDir;
  delete env['ELECTRON_RENDERER_URL'];
  delete env['ELECTRON_RUN_AS_NODE'];
  const app = await electron.launch({ args: ['.'], env });
  running.push(app);
  const page = await app.firstWindow();
  await page.setViewportSize({ width: 1280, height: 800 });
  return { app, page };
}

const nav = (page: Page) => page.getByRole('navigation', { name: 'Main' });
const main = (page: Page) => page.getByRole('main');
const details = (page: Page) => page.getByRole('complementary', { name: 'Task details' });
const taskButtons = (page: Page, title: string) =>
  main(page).getByRole('button', { name: new RegExp(`^${title}`) });

function localDate(offset = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

async function openProject(page: Page) {
  await nav(page)
    .locator('.sidebar__projects')
    .getByRole('button', { name: 'Home', exact: true })
    .click();
  await expect(page.getByRole('heading', { name: 'Home', level: 1 })).toBeVisible();
}

async function addTaskDueToday(page: Page, title: string) {
  await page.getByLabel('Add a task').fill(title);
  await page.getByLabel('Add a task').press('Enter');
  await taskButtons(page, title).first().click();
  await details(page).getByLabel('Due date').fill(localDate());
  await details(page).getByLabel('Due date').blur();
  await expect(details(page).getByLabel('Due date')).toHaveValue(localDate());
}

let dataDir: string;
test.beforeEach(() => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'projectforge-e2e-'));
});
test.afterEach(async () => {
  await Promise.all(running.splice(0).map((app) => app.close().catch(() => undefined)));
  fs.rmSync(dataDir, { recursive: true, force: true });
});

test('recurring tasks: daily and after completion, skip, calendar, switch off and on', async () => {
  test.setTimeout(120_000);
  const first = await launch(dataDir);
  let { page } = first;
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.getByLabel('Profile name').fill('Repeats');
  await page.getByRole('button', { name: 'Create profile' }).click();
  await nav(page).getByRole('button', { name: 'Projects', exact: true }).click();
  await page.getByRole('button', { name: 'New project' }).click();
  await page.getByLabel('Name').fill('Home');
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('heading', { name: 'Home', level: 1 })).toBeVisible();

  // Daily: tomorrow's occurrence is made at once.
  await addTaskDueToday(page, 'Water plants');
  await details(page).getByRole('button', { name: 'Repeat: Does not repeat' }).click();
  const repeat = page.getByRole('dialog', { name: 'Repeat' });
  await expect(repeat.getByRole('listitem')).toHaveCount(5);
  await repeat.getByRole('button', { name: 'Save' }).click();
  await expect(repeat).toBeHidden();
  await expect(details(page).getByRole('button', { name: 'Repeat: Every day' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(taskButtons(page, 'Water plants')).toHaveCount(2);
  await expect(main(page).getByRole('img', { name: 'Repeats' }).first()).toBeVisible();

  // Complete today's; then skip tomorrow's.
  await main(page).getByRole('checkbox', { name: 'Done: Water plants' }).first().click();
  await expect(taskButtons(page, 'Water plants')).toHaveCount(1);
  await taskButtons(page, 'Water plants').first().click();
  await details(page).getByRole('button', { name: 'Skip this occurrence' }).click();
  await expect(page.getByText('Occurrence skipped.')).toBeVisible();
  await page.keyboard.press('Escape');

  // After completion: the next one comes a week after it is completed.
  await addTaskDueToday(page, 'Clean filter');
  await details(page).getByRole('button', { name: 'Repeat: Does not repeat' }).click();
  await repeat.getByLabel('Frequency').selectOption('weekly');
  await repeat.getByLabel('After I complete it').check();
  await repeat.getByRole('button', { name: 'Save' }).click();
  await page.keyboard.press('Escape');
  await expect(taskButtons(page, 'Clean filter')).toHaveCount(1);
  await main(page).getByRole('checkbox', { name: 'Done: Clean filter' }).first().click();
  await expect(taskButtons(page, 'Clean filter')).toHaveCount(1);
  await taskButtons(page, 'Clean filter').first().click();
  await expect(details(page).getByLabel('Due date')).toHaveValue(localDate(7));
  await page.keyboard.press('Escape');

  // The calendar shows the days still to come.
  await nav(page).getByRole('button', { name: 'Calendar' }).click();
  await expect(
    main(page)
      .getByRole('button', { name: /Water plants, repeats/ })
      .first(),
  ).toBeVisible();

  // Switched off: no badges, no Repeat field, no upcoming entries; nothing is deleted.
  await nav(page).getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('switch', { name: 'Recurring tasks' }).click();
  await expect(page.getByText('2 repeating tasks kept while off')).toBeVisible();
  await nav(page).getByRole('button', { name: 'Calendar' }).click();
  await expect(main(page).getByRole('button', { name: /repeats/ })).toHaveCount(0);
  await openProject(page);
  await expect(main(page).getByRole('img', { name: 'Repeats' })).toHaveCount(0);
  await taskButtons(page, 'Clean filter').first().click();
  await expect(details(page).getByLabel('Priority')).toBeVisible();
  await expect(details(page).getByRole('button', { name: /^Repeat:/ })).toHaveCount(0);
  await page.keyboard.press('Escape');

  // Still off after a restart; switched on again, nothing is flooded in.
  await first.app.close();
  ({ page } = await launch(dataDir));
  await expect(page.getByRole('heading', { name: 'Today', level: 1 })).toBeVisible();
  await nav(page).getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByRole('switch', { name: 'Recurring tasks' })).not.toBeChecked();
  await page.getByRole('switch', { name: 'Recurring tasks' }).click();
  await openProject(page);
  await page.getByRole('button', { name: 'Table' }).click();
  await expect(
    page.getByRole('grid', { name: 'Tasks in Home' }).getByText('Water plants'),
  ).toHaveCount(2);
  expect(errors).toEqual([]);
});
