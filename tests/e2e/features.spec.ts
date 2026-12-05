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

/** Workflow 33: feature preferences and personalisation (ADR-0027, L1.4, L6.8, L6.13). */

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
const taskButton = (page: Page, title: string) =>
  main(page).getByRole('button', { name: new RegExp(`^${title}`) });

const SWITCHES = [
  'Notes',
  'Board view',
  'Calendar',
  'Recurring tasks',
  'Milestones',
  'Activity',
  'Custom fields',
  'Templates',
  'Favourites, icons, and covers',
];

async function openSettings(page: Page) {
  await nav(page).getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByRole('heading', { name: 'Features' })).toBeVisible();
}

async function setAll(page: Page, on: boolean) {
  await openSettings(page);
  for (const name of SWITCHES) {
    const toggle = page.getByRole('switch', { name });
    if ((await toggle.isChecked()) !== on) await toggle.click();
    await expect(toggle).toBeChecked({ checked: on });
  }
}

async function openProject(page: Page) {
  await nav(page)
    .locator('.sidebar__projects')
    .getByRole('button', { name: 'Website', exact: true })
    .click();
  await expect(page.getByRole('heading', { name: 'Website', level: 1 })).toBeVisible();
}

let dataDir: string;
test.beforeEach(() => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'projectforge-e2e-'));
});
test.afterEach(async () => {
  await Promise.all(running.splice(0).map((app) => app.close().catch(() => undefined)));
  fs.rmSync(dataDir, { recursive: true, force: true });
});

test('features: switched off everywhere, kept, and back unchanged after a restart', async () => {
  test.setTimeout(120_000);
  const first = await launch(dataDir);
  let { page } = first;
  await expect(page.getByText(/choose which features Katha shows/)).toBeVisible();
  await page.getByLabel('Profile name').fill('Features');
  await page.getByRole('button', { name: 'Create profile' }).click();

  // A project with a task, a milestone, a custom field value, a star, and a note.
  await nav(page).getByRole('button', { name: 'Projects', exact: true }).click();
  await page.getByRole('button', { name: 'New project' }).click();
  await page.getByLabel('Name').fill('Website');
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('heading', { name: 'Website', level: 1 })).toBeVisible();
  await page.getByLabel('Add a task').fill('Design');
  await page.getByLabel('Add a task').press('Enter');
  await expect(taskButton(page, 'Design')).toBeVisible();
  await page.getByRole('button', { name: 'New milestone' }).click();
  const milestoneDialog = page.getByRole('dialog', { name: 'New milestone' });
  await milestoneDialog.getByLabel('Name').fill('Launch');
  await milestoneDialog.getByRole('button', { name: 'Create milestone' }).click();
  await expect(milestoneDialog).toBeHidden();
  await page.getByRole('button', { name: 'More project actions' }).click();
  await page.getByRole('menuitem', { name: 'Custom fields…' }).click();
  const fields = page.getByRole('dialog', { name: 'Custom fields' });
  await fields.getByLabel('Name', { exact: true }).fill('Estimate');
  await fields.getByLabel('Type', { exact: true }).selectOption({ label: 'Text' });
  await fields.getByRole('button', { name: 'Add field' }).click();
  await expect(fields.getByLabel('Name of field Estimate')).toBeVisible();
  await fields.getByRole('button', { name: 'Done' }).click();
  await taskButton(page, 'Design').click();
  await details(page).getByLabel('Estimate').fill('3 days');
  await details(page).getByLabel('Estimate').press('Enter');
  await details(page).getByLabel('Milestone').selectOption({ label: 'Launch' });
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'More project actions' }).click();
  await page.getByRole('menuitem', { name: 'Add to favourites' }).click();
  await page.keyboard.press('Control+k');
  await page.keyboard.type('new note in');
  await page.keyboard.press('Enter');
  await page.getByLabel('Note title').fill('Roadmap');
  await expect(page.getByTestId('note-save-state')).toHaveText('Saved');

  // Everything off: the note screen is left, and nothing of the features remains.
  await setAll(page, false);
  await expect(page.getByText('1 note kept while off')).toBeVisible();
  const entries = nav(page).locator('.nav').getByRole('button');
  await expect(entries).toHaveText(['Today', 'My tasks', 'Inbox', 'Projects']);
  await expect(nav(page).getByRole('button', { name: 'Trash' })).toBeVisible();
  await expect(nav(page).getByRole('list', { name: 'Favourites' })).toBeHidden();

  await page.keyboard.press('Control+k');
  const palette = page.getByRole('dialog', { name: 'Command palette' });
  await expect(palette.getByRole('option', { name: /New task/ })).toBeVisible();
  for (const name of [/New note/, /Go to Notes/, /Go to Calendar/, /from a template/]) {
    await expect(palette.getByRole('option', { name })).toHaveCount(0);
  }
  await page.keyboard.press('Escape');

  await openProject(page);
  await expect(page.getByRole('tablist')).toHaveCount(0);
  await expect(main(page).getByRole('button', { name: 'Board' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Notes' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Milestones' })).toHaveCount(0);
  await main(page).getByRole('button', { name: 'Table' }).click();
  const headers = page.getByRole('grid', { name: 'Tasks in Website' }).getByRole('columnheader');
  await expect(headers.first()).toHaveText('Title');
  await expect(headers.filter({ hasText: 'Milestone' })).toHaveCount(0);
  await expect(headers.filter({ hasText: 'Estimate' })).toHaveCount(0);
  await main(page).getByRole('button', { name: 'List' }).click();
  await taskButton(page, 'Design').click();
  await expect(details(page).getByLabel('Priority')).toBeVisible();
  await expect(details(page).getByLabel('Milestone')).toHaveCount(0);
  await expect(details(page).getByRole('heading', { name: 'Fields' })).toHaveCount(0);
  await expect(details(page).getByRole('tab', { name: 'Activity' })).toHaveCount(0);
  await page.keyboard.press('Escape');

  await nav(page).getByRole('button', { name: 'Today' }).click();
  await expect(page.getByRole('heading', { name: 'Active projects' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Recent activity' })).toHaveCount(0);

  await page.keyboard.press('Control+o');
  await page.keyboard.type('Roadmap');
  await expect(palette.getByText(/No .*match|Search everything/).first()).toBeVisible();
  await expect(palette.getByRole('option', { name: /^Roadmap/ })).toHaveCount(0);
  await page.keyboard.press('Escape');

  // Still off after a restart.
  await first.app.close();
  ({ page } = await launch(dataDir));
  await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible();
  await expect(nav(page).getByRole('button', { name: 'Notes' })).toHaveCount(0);

  // Everything on again: the data is back, unchanged.
  await setAll(page, true);
  await expect(nav(page).getByRole('list', { name: 'Favourites' })).toBeVisible();
  await openProject(page);
  await expect(page.getByRole('tab', { name: 'Activity' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Milestones' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Notes' })).toBeVisible();
  await expect(main(page).getByText('Roadmap')).toBeVisible();
  await taskButton(page, 'Design').click();
  await expect(details(page).getByLabel('Estimate')).toHaveValue('3 days');
  await expect(details(page).getByLabel('Milestone')).toHaveValue(/.+/);
  await expect(details(page).getByLabel('Milestone').locator('option:checked')).toHaveText(
    'Launch',
  );
});

test('text size, density, and shortcuts: no sideways scrolling, and a rebound key after a restart', async () => {
  test.setTimeout(120_000);
  const first = await launch(dataDir);
  let { page } = first;
  await page.getByLabel('Profile name').fill('Big text');
  await page.getByRole('button', { name: 'Create profile' }).click();
  await page.getByTestId('active-profile').waitFor();
  await page.evaluate(async () => {
    const project = await window.api.projects.create({ name: 'Website', color: 'blue' });
    if (!project.ok) throw new Error('seed');
    for (let i = 0; i < 12; i += 1) {
      await window.api.tasks.create({
        projectId: project.data.id,
        title: `A long task title ${i}`,
      });
    }
  });

  await openSettings(page);
  await page.getByLabel('Text size').selectOption('130');
  await page.getByRole('radio', { name: 'Compact' }).check();
  await page.setViewportSize({ width: 900, height: 600 });

  const noSidewaysScroll = () =>
    page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  for (const screen of ['Today', 'My tasks', 'Settings']) {
    await nav(page).getByRole('button', { name: screen, exact: true }).click();
    expect(await noSidewaysScroll(), screen).toBe(true);
  }
  await nav(page).getByRole('button', { name: 'My tasks', exact: true }).click();
  await main(page).getByRole('button', { name: 'Table' }).click();
  expect(await noSidewaysScroll(), 'My tasks table').toBe(true);
  await openProject(page);
  expect(await noSidewaysScroll(), 'project').toBe(true);

  // Rebind the palette to Ctrl+P; it is kept after a restart.
  await page.setViewportSize({ width: 1280, height: 800 });
  await openSettings(page);
  await page.getByRole('button', { name: 'Change shortcut for Command palette' }).click();
  await page.keyboard.press('Control+b');
  await expect(page.getByText('Ctrl+B is used for editing.')).toBeVisible();
  await page.keyboard.press('Control+p');
  await expect(
    page.getByRole('button', { name: 'Reset shortcut for Command palette' }),
  ).toBeVisible();
  await first.app.close();
  ({ page } = await launch(dataDir));
  await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible();
  await page.keyboard.press('Control+p');
  await expect(page.getByRole('dialog', { name: 'Command palette' })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+k');
  await expect(page.getByRole('dialog', { name: 'Command palette' })).toBeHidden();
});
