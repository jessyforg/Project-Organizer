import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { makeStandalone, openDatabase } from '../../src/main/db/connection';
import { migrate } from '../../src/main/db/migrator';
import { appMigrations } from '../../src/main/db/migrations/app';
import { profileMigrations } from '../../src/main/db/migrations/profile';
import { nullLogger } from '../../src/main/platform/logger';
import { createProfileServices, runProfileMaintenance } from '../../src/main/services';
import { ensureInbox } from '../../src/main/services/projects';
import { fakeClock, tempDir } from './helpers';

/**
 * Upgrade tests against committed databases from earlier schema versions (TESTING.md §3).
 * Committed files catch accidental edits to old migrations, which fixtures generated at
 * test time would not. When a version is released with a new migration, add its fixture with:
 *   REGENERATE_FIXTURES=1 npx vitest run tests/unit/fixtures.test.ts
 * Only missing files are built; committed ones are never rewritten.
 */
const DIR = path.resolve(__dirname, '../fixtures');
const clock = fakeClock('2026-10-17T00:00:00.000Z');

// Released in 0.4.0 and 0.5.0: archived notes. Holds an app link written as Markdown, so the
// upgrade to v6 must build the link index from it.
const V5_TARGET = '5c4b3a29-1807-4f6e-9d5c-4b3a2f1e0d9c';
const V5_SOURCE = '6d5c4b3a-2918-4a7f-8e6d-5c4b3a2f1e0d';
function fillV5(db: ReturnType<typeof openDatabase>) {
  ensureInbox({ db, clock, newId: randomUUID });
  const inbox = db.prepare('SELECT id FROM projects WHERE is_inbox = 1').get() as { id: string };
  const note = db.prepare(
    `INSERT INTO notes (id, project_id, title, body, archived_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'x', 'x')`,
  );
  note.run(V5_TARGET, inbox.id, 'Roadmap', 'Where we are going', null);
  note.run(V5_SOURCE, inbox.id, 'Weekly', `See [Roadmap](projectforge://note/${V5_TARGET}).`, null);
  note.run(randomUUID(), inbox.id, 'Old', 'Archived note', 'x');
}

// Released in 0.6.0 and 0.7.0: note links and attachments. Its upgrade to v7 adds favourites,
// icons, and covers, and must keep the attachment and the link index.
const V6_NOTE = '7e6d5c4b-3a29-4b8f-9e7d-6c5b4a3f2e1d';
const V6_FILE = '8f7e6d5c-4b3a-4c9f-8e7d-6c5b4a3f2e1e';
function fillV6(db: ReturnType<typeof openDatabase>) {
  ensureInbox({ db, clock, newId: randomUUID });
  const inbox = db.prepare('SELECT id FROM projects WHERE is_inbox = 1').get() as { id: string };
  db.prepare(
    `INSERT INTO notes (id, project_id, title, body, created_at, updated_at)
     VALUES (?, ?, 'Trip', ?, 'x', 'x')`,
  ).run(V6_NOTE, inbox.id, `![Map](projectforge://file/${V6_FILE})`);
  db.prepare(
    `INSERT INTO attachments (id, note_id, name, kind, mime, size, sha256, data, created_at)
     VALUES (?, ?, 'map.png', 'image', 'image/png', 3, 'x', X'010203', 'x')`,
  ).run(V6_FILE, V6_NOTE);
  db.prepare("INSERT INTO note_links VALUES (?, 'note', ?)").run(V6_NOTE, V6_NOTE);
}

// Released in 0.8.0: favourites, icons, and covers. Its upgrade to v8 rebuilds the favourites
// table for milestones and must keep this favourite.
const V7_PROJECT = '9a8b7c6d-5e4f-4a3b-9c2d-1e0f9a8b7c6e';
function fillV7(db: ReturnType<typeof openDatabase>) {
  ensureInbox({ db, clock, newId: randomUUID });
  db.prepare(
    `INSERT INTO projects (id, name, icon, cover, created_at, updated_at)
     VALUES (?, 'Website', 'emoji:🚀', 'preset:ocean', 'x', 'x')`,
  ).run(V7_PROJECT);
  db.prepare(
    `INSERT INTO favourites (id, project_id, sort_key, created_at) VALUES (?, ?, 1024, 'x')`,
  ).run(randomUUID(), V7_PROJECT);
}

// Released in 0.9.0 stage 1 (a test build): milestones. Its upgrade to v9 adds the activity log.
const V8_PROJECT = '0b1c2d3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e';
const V8_MILESTONE = '1c2d3e4f-5a6b-4c7d-9e8f-0a1b2c3d4e5f';
function fillV8(db: ReturnType<typeof openDatabase>) {
  ensureInbox({ db, clock, newId: randomUUID });
  db.prepare(
    `INSERT INTO projects (id, name, created_at, updated_at) VALUES (?, 'Website', 'x', 'x')`,
  ).run(V8_PROJECT);
  db.prepare(
    `INSERT INTO milestones (id, project_id, name, target_date, created_at, updated_at)
     VALUES (?, ?, 'Beta', '2026-11-01', 'x', 'x')`,
  ).run(V8_MILESTONE, V8_PROJECT);
}

// Built at 0.9.0 stage 2: the activity log. Its upgrade to v10 adds custom fields.
const V9_TASK = '2d3e4f5a-6b7c-4d8e-8f9a-0b1c2d3e4f5a';
function fillV9(db: ReturnType<typeof openDatabase>) {
  const ctx = { db, clock, newId: randomUUID };
  ensureInbox(ctx);
  const inbox = db.prepare('SELECT id FROM projects WHERE is_inbox = 1').get() as { id: string };
  const status = db
    .prepare('SELECT id FROM project_statuses WHERE project_id = ? AND is_default = 1')
    .get(inbox.id) as { id: string };
  db.prepare(
    `INSERT INTO tasks (id, project_id, status_id, title, sort_key, created_at, updated_at)
     VALUES (?, ?, ?, 'Write copy', 1024, 'x', 'x')`,
  ).run(V9_TASK, inbox.id, status.id);
  db.prepare(
    `INSERT INTO activity_events (at, item_kind, item_id, project_id, title, action)
     VALUES ('2026-10-24T00:00:00.000Z', 'task', ?, ?, 'Write copy', 'created')`,
  ).run(V9_TASK, inbox.id);
}

// Built at 0.9.0 stage 4: custom fields. Its upgrade to v11 adds templates.
const V10_TASK = '3e4f5a6b-7c8d-4e9f-9a0b-1c2d3e4f5a6b';
const V10_FIELD = '4f5a6b7c-8d9e-4f0a-8b1c-2d3e4f5a6b7c';
function fillV10(db: ReturnType<typeof openDatabase>) {
  ensureInbox({ db, clock, newId: randomUUID });
  const inbox = db.prepare('SELECT id FROM projects WHERE is_inbox = 1').get() as { id: string };
  const status = db
    .prepare('SELECT id FROM project_statuses WHERE project_id = ? AND is_default = 1')
    .get(inbox.id) as { id: string };
  db.prepare(
    `INSERT INTO tasks (id, project_id, status_id, title, sort_key, created_at, updated_at)
     VALUES (?, ?, ?, 'Estimate me', 1024, 'x', 'x')`,
  ).run(V10_TASK, inbox.id, status.id);
  db.prepare(
    `INSERT INTO custom_fields (id, project_id, name, name_key, type, sort_key, created_at, updated_at)
     VALUES (?, ?, 'Estimate', 'estimate', 'number', 1024, 'x', 'x')`,
  ).run(V10_FIELD, inbox.id);
  db.prepare("INSERT INTO custom_values (task_id, field_id, value_json) VALUES (?, ?, '3')").run(
    V10_TASK,
    V10_FIELD,
  );
}

// Built at 0.9.0 (released): templates. Its upgrade to v12 adds recurring tasks.
const V11_TEMPLATE = '5a6b7c8d-9e0f-4a1b-8c2d-3e4f5a6b7c8d';
function fillV11(db: ReturnType<typeof openDatabase>) {
  fillV10(db);
  db.prepare(
    `INSERT INTO templates (id, name, name_key, description, content_json, created_at, updated_at)
     VALUES (?, 'Weekly review', 'weekly review', NULL, ?, 'x', 'x')`,
  ).run(
    V11_TEMPLATE,
    JSON.stringify({
      version: 1,
      project: { kind: 'general', color: null, description: null },
      statuses: [
        { name: 'To do', category: 'todo', isDefault: true },
        { name: 'Done', category: 'done', isDefault: false },
      ],
      tags: [],
      milestones: [],
      fields: [],
      tasks: [],
      notes: [],
    }),
  );
}

// Built at 1.0.0 stage 2: recurring tasks. Its upgrade to v13 adds reminders.
function fillV12(db: ReturnType<typeof openDatabase>) {
  fillV11(db);
  const inbox = db.prepare('SELECT id FROM projects WHERE is_inbox = 1').get() as { id: string };
  db.prepare(
    `INSERT INTO task_series (id, project_id, rule_json, title, active_from, created_at, updated_at)
     VALUES ('6b7c8d9e-0f1a-4b2c-9d3e-4f5a6b7c8d9e', ?, ?, 'Water plants', '2026-03-10', 'x', 'x')`,
  ).run(
    inbox.id,
    JSON.stringify({ frequency: 'daily', interval: 1, mode: 'schedule', start: '2026-03-10' }),
  );
  db.prepare(
    "UPDATE tasks SET series_id = '6b7c8d9e-0f1a-4b2c-9d3e-4f5a6b7c8d9e', occurrence_date = '2026-03-10' WHERE id = ?",
  ).run(V10_TASK);
}

async function build(
  file: string,
  migrations: typeof profileMigrations,
  fill: (db: ReturnType<typeof openDatabase>) => void,
) {
  if (fs.existsSync(file)) return;
  const db = openDatabase(file);
  await migrate({ db, migrations, snapshotDir: tempDir(), clock, logger: nullLogger });
  fill(db);
  db.close();
  makeStandalone(file);
}

if (process.env['REGENERATE_FIXTURES']) {
  it('regenerates fixtures', async () => {
    fs.mkdirSync(DIR, { recursive: true });
    await build(path.join(DIR, 'app-v1.db'), appMigrations.slice(0, 1), (db) => {
      db.prepare(
        `INSERT INTO profiles (id, display_name, name_key, created_at, updated_at, last_opened_at)
         VALUES ('6f1c2a7e-4b8d-4c1e-9a3f-2d5e6b7c8d9e', 'Ñora', 'ñora', 'x', 'x', 'x')`,
      ).run();
    });
    await build(path.join(DIR, 'profile-v1.db'), profileMigrations.slice(0, 1), (db) => {
      db.prepare(
        "INSERT INTO settings (key, value_json, updated_at) VALUES ('theme', '\"dark\"', 'x')",
      ).run();
    });
    await build(path.join(DIR, 'profile-v2.db'), profileMigrations.slice(0, 2), (db) => {
      const ctx = { db, clock, newId: randomUUID };
      ensureInbox(ctx);
      const s = createProfileServices(ctx);
      const folder = s.folders.create({ name: 'Work' });
      const tag = s.tags.create({ name: 'Bug', color: 'red' });
      const project = s.projects.create({ name: 'Website', folderId: folder.id, tagIds: [tag.id] });
      const a = s.tasks.create({
        title: 'Design',
        projectId: project.id,
        priority: 'high',
        dueDate: '2026-11-01',
      });
      const b = s.tasks.create({ title: 'Build', projectId: project.id, tagIds: [tag.id] });
      s.tasks.create({ title: 'Wireframes', parentTaskId: a.id });
      s.dependencies.add({ taskId: b.id, dependsOnTaskId: a.id });
      s.tasks.setCompleted(s.tasks.create({ title: 'Domain', projectId: project.id }).id, true);
      s.trash.trashTask(s.tasks.create({ title: 'Old idea', projectId: project.id }).id);
      s.settings.update({ theme: 'dark' });
    });
    // Released in 0.2.0. Filled with SQL because today's services expect later columns.
    await build(path.join(DIR, 'profile-v3.db'), profileMigrations.slice(0, 3), (db) => {
      ensureInbox({ db, clock, newId: randomUUID });
      const inbox = db.prepare('SELECT id FROM projects WHERE is_inbox = 1').get() as {
        id: string;
      };
      db.prepare(
        `INSERT INTO tags (id, name, name_key, color, created_at, updated_at)
         VALUES ('3c0d5b2a-1f4e-4a7b-9c8d-0e1f2a3b4c5d', 'Idea', 'idea', 'blue', 'x', 'x')`,
      ).run();
      db.prepare(
        `INSERT INTO notes (id, project_id, title, body, created_at, updated_at)
         VALUES ('9b8a7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d', ?, 'Roadmap',
                 '# Roadmap\n\n- [ ] Ship folders', 'x', 'x')`,
      ).run(inbox.id);
      db.prepare(
        `INSERT INTO note_tags (note_id, tag_id)
         VALUES ('9b8a7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d', '3c0d5b2a-1f4e-4a7b-9c8d-0e1f2a3b4c5d')`,
      ).run();
    });
    // Released in the 0.3.0 installer: note folders.
    await build(path.join(DIR, 'profile-v4.db'), profileMigrations.slice(0, 4), (db) => {
      ensureInbox({ db, clock, newId: randomUUID });
      const inbox = db.prepare('SELECT id FROM projects WHERE is_inbox = 1').get() as {
        id: string;
      };
      db.prepare(
        `INSERT INTO note_folders (id, name, name_key, created_at, updated_at)
         VALUES ('4e3d2c1b-0a9f-4e8d-9c7b-6a5f4e3d2c1b', 'Plans', 'plans', 'x', 'x')`,
      ).run();
      db.prepare(
        `INSERT INTO notes (id, project_id, folder_id, title, body, created_at, updated_at)
         VALUES ('8a7b6c5d-4e3f-4a2b-9c1d-0e9f8a7b6c5d', ?, '4e3d2c1b-0a9f-4e8d-9c7b-6a5f4e3d2c1b',
                 'Retro', 'What went well', 'x', 'x')`,
      ).run(inbox.id);
    });
    await build(path.join(DIR, 'profile-v5.db'), profileMigrations.slice(0, 5), fillV5);
    await build(path.join(DIR, 'profile-v6.db'), profileMigrations.slice(0, 6), fillV6);
    await build(path.join(DIR, 'profile-v7.db'), profileMigrations.slice(0, 7), fillV7);
    await build(path.join(DIR, 'profile-v8.db'), profileMigrations.slice(0, 8), fillV8);
    await build(path.join(DIR, 'profile-v9.db'), profileMigrations.slice(0, 9), fillV9);
    await build(path.join(DIR, 'profile-v10.db'), profileMigrations.slice(0, 10), fillV10);
    await build(path.join(DIR, 'profile-v11.db'), profileMigrations.slice(0, 11), fillV11);
    await build(path.join(DIR, 'profile-v12.db'), profileMigrations.slice(0, 12), fillV12);
  });
} else {
  describe('upgrades from committed fixtures', () => {
    const copy = (name: string) => {
      const file = path.join(tempDir(), name);
      fs.copyFileSync(path.join(DIR, name), file);
      return file;
    };

    it.each([
      ['app-v1.db', appMigrations],
      ['profile-v1.db', profileMigrations],
      ['profile-v2.db', profileMigrations],
      ['profile-v3.db', profileMigrations],
      ['profile-v4.db', profileMigrations],
      ['profile-v5.db', profileMigrations],
      ['profile-v6.db', profileMigrations],
      ['profile-v7.db', profileMigrations],
      ['profile-v8.db', profileMigrations],
      ['profile-v9.db', profileMigrations],
      ['profile-v10.db', profileMigrations],
      ['profile-v11.db', profileMigrations],
      ['profile-v12.db', profileMigrations],
    ] as const)(
      '%s upgrades to the current schema with integrity intact',
      async (name, migrations) => {
        const db = openDatabase(copy(name));
        const result = await migrate({
          db,
          migrations,
          snapshotDir: tempDir(),
          clock,
          logger: nullLogger,
        });
        expect(result.toVersion).toBe(migrations.length);
        expect(db.pragma('integrity_check', { simple: true })).toBe('ok');
        expect(db.pragma('foreign_key_check')).toEqual([]);
        db.close();
      },
    );

    it('keeps profile v2 data and its relationships', async () => {
      const db = openDatabase(copy('profile-v2.db'));
      await migrate({
        db,
        migrations: profileMigrations,
        snapshotDir: tempDir(),
        clock,
        logger: nullLogger,
      });
      const s = createProfileServices({ db, clock, newId: randomUUID });
      const website = s.projects.list().find((p) => p.name === 'Website')!;
      expect(website.tagIds).toHaveLength(1);
      const titles = s.tasks
        .list({ projectId: website.id })
        .map((t) => t.title)
        .sort();
      expect(titles).toEqual(['Build', 'Design', 'Domain', 'Wireframes']);
      const build = s.tasks.list({ text: 'Build' })[0]!;
      expect(build.prerequisiteIds).toHaveLength(1);
      expect(s.trash.list().map((e) => e.title)).toEqual(['Old idea']);
      expect(s.projects.progress(website.id)).toEqual({ done: 1, total: 3, ratio: 1 / 3 });
      expect(s.settings.get().theme).toBe('dark');
      // Schema v3: notes work on an upgraded profile and are searchable.
      s.notes.create({ title: 'After upgrade', projectId: website.id, body: 'Launch checklist' });
      expect(s.search.search('checklist').notes.map((n) => n.title)).toEqual(['After upgrade']);
      db.close();
    });

    it('keeps profile v3 notes and tags, and adds note folders (schema v4)', async () => {
      const db = openDatabase(copy('profile-v3.db'));
      await migrate({
        db,
        migrations: profileMigrations,
        snapshotDir: tempDir(),
        clock,
        logger: nullLogger,
      });
      const s = createProfileServices({ db, clock, newId: randomUUID });
      const [roadmap] = s.notes.list();
      expect(roadmap).toMatchObject({
        title: 'Roadmap',
        folderId: null,
        tagIds: [expect.any(String)],
      });
      expect(s.notes.get(roadmap!.id).body).toBe('# Roadmap\n\n- [ ] Ship folders');
      const folder = s.noteFolders.create({ name: 'Plans' });
      s.notes.setFolder({ id: roadmap!.id, folderId: folder.id });
      expect(s.noteFolders.list()).toEqual([expect.objectContaining({ noteCount: 1 })]);
      expect(s.search.search('folders').notes.map((n) => n.title)).toEqual(['Roadmap']);
      db.close();
    });

    it('keeps profile v4 note folders, and adds note archiving (schema v5)', async () => {
      const db = openDatabase(copy('profile-v4.db'));
      await migrate({
        db,
        migrations: profileMigrations,
        snapshotDir: tempDir(),
        clock,
        logger: nullLogger,
      });
      const s = createProfileServices({ db, clock, newId: randomUUID });
      const [retro] = s.notes.list();
      expect(retro).toMatchObject({ title: 'Retro', archivedAt: null });
      expect(s.noteFolders.list()).toEqual([
        expect.objectContaining({ name: 'Plans', noteCount: 1 }),
      ]);
      s.notes.archive(retro!.id);
      expect(s.notes.list()).toEqual([]);
      expect(s.noteFolders.list()[0]!.noteCount).toBe(0);
      db.close();
    });

    it('keeps profile v5 notes, and builds the link index on opening (schema v6)', async () => {
      const db = openDatabase(copy('profile-v5.db'));
      await migrate({
        db,
        migrations: profileMigrations,
        snapshotDir: tempDir(),
        clock,
        logger: nullLogger,
      });
      const ctx = { db, clock, newId: randomUUID };
      runProfileMaintenance(ctx, nullLogger);
      const s = createProfileServices(ctx);
      expect(s.notes.list({ archived: 'only' }).map((n) => n.title)).toEqual(['Old']);
      expect(s.notes.backlinks(V5_TARGET).linked).toEqual([
        expect.objectContaining({ noteId: V5_SOURCE, snippet: 'See Roadmap.' }),
      ]);
      db.close();
    });

    it('keeps profile v6 links and files, and adds favourites, icons, and covers (schema v7)', async () => {
      const db = openDatabase(copy('profile-v6.db'));
      await migrate({
        db,
        migrations: profileMigrations,
        snapshotDir: tempDir(),
        clock,
        logger: nullLogger,
      });
      expect(db.prepare('SELECT count(*) AS n FROM note_links').get()).toEqual({ n: 1 });
      const ctx = { db, clock, newId: randomUUID };
      runProfileMaintenance(ctx, nullLogger);
      const s = createProfileServices(ctx);
      expect(s.notes.get(V6_NOTE)).toMatchObject({
        title: 'Trip',
        icon: null,
        cover: null,
        favourite: false,
      });
      expect(s.attachments.info([V6_FILE])[0]).toMatchObject({ name: 'map.png', missing: false });
      s.favourites.set({ kind: 'note', id: V6_NOTE, starred: true });
      s.looks.setIcon({ kind: 'note', id: V6_NOTE, value: 'emoji:✈️' });
      expect(s.favourites.list()).toEqual([
        expect.objectContaining({ itemId: V6_NOTE, icon: 'emoji:✈️' }),
      ]);
      db.close();
    });

    it('keeps profile v7 favourites, icons, and covers, and adds milestones (schema v8)', async () => {
      const db = openDatabase(copy('profile-v7.db'));
      await migrate({
        db,
        migrations: profileMigrations,
        snapshotDir: tempDir(),
        clock,
        logger: nullLogger,
      });
      const ctx = { db, clock, newId: randomUUID };
      runProfileMaintenance(ctx, nullLogger);
      const s = createProfileServices(ctx);
      expect(s.projects.get(V7_PROJECT)).toMatchObject({
        icon: 'emoji:🚀',
        cover: 'preset:ocean',
        favourite: true,
      });
      const milestone = s.milestones.create({ projectId: V7_PROJECT, name: 'Launch' });
      s.favourites.set({ kind: 'milestone', id: milestone.id, starred: true });
      expect(s.favourites.list().map((f) => f.kind)).toEqual(['project', 'milestone']);
      expect(db.pragma('foreign_key_check')).toEqual([]);
      db.close();
    });

    it('keeps profile v8 milestones, and starts the activity log (schema v9)', async () => {
      const db = openDatabase(copy('profile-v8.db'));
      await migrate({
        db,
        migrations: profileMigrations,
        snapshotDir: tempDir(),
        clock,
        logger: nullLogger,
      });
      const ctx = { db, clock, newId: randomUUID };
      runProfileMaintenance(ctx, nullLogger);
      const s = createProfileServices(ctx);
      expect(s.milestones.get(V8_MILESTONE)).toMatchObject({ name: 'Beta' });
      expect(s.activity.forProject({ projectId: V8_PROJECT, limit: 10 })).toEqual([]);
      s.milestones.setCompleted(V8_MILESTONE, true);
      expect(s.activity.forProject({ projectId: V8_PROJECT, limit: 10 })).toEqual([
        expect.objectContaining({ itemKind: 'milestone', action: 'completed', title: 'Beta' }),
      ]);
      db.close();
    });

    it('keeps profile v9 activity, and adds custom fields (schema v10)', async () => {
      const db = openDatabase(copy('profile-v9.db'));
      await migrate({
        db,
        migrations: profileMigrations,
        snapshotDir: tempDir(),
        clock,
        logger: nullLogger,
      });
      const ctx = { db, clock, newId: randomUUID };
      runProfileMaintenance(ctx, nullLogger);
      const s = createProfileServices(ctx);
      const task = s.tasks.get(V9_TASK);
      expect(task.customValues).toEqual({});
      expect(s.activity.forItem({ kind: 'task', id: V9_TASK, limit: 5 })).toHaveLength(1);
      const field = s.customFields.create({
        projectId: task.projectId,
        name: 'Estimate',
        type: 'number',
      });
      s.customFields.setValue({ taskId: V9_TASK, fieldId: field.id, value: 3 });
      expect(s.tasks.get(V9_TASK).customValues).toEqual({ [field.id]: 3 });
      db.close();
    });

    it('keeps profile v12 recurring tasks, and adds reminders (schema v13)', async () => {
      const db = openDatabase(copy('profile-v12.db'));
      await migrate({
        db,
        migrations: profileMigrations,
        snapshotDir: tempDir(),
        clock,
        logger: nullLogger,
      });
      const ctx = { db, clock, newId: randomUUID };
      const s = createProfileServices(ctx);
      expect(s.tasks.get(V10_TASK).seriesId).toBe('6b7c8d9e-0f1a-4b2c-9d3e-4f5a6b7c8d9e');
      expect(s.reminders.list(V10_TASK)).toEqual([]);
      db.close();
    });

    it('keeps profile v11 templates and tasks, and adds recurring tasks (schema v12)', async () => {
      const db = openDatabase(copy('profile-v11.db'));
      await migrate({
        db,
        migrations: profileMigrations,
        snapshotDir: tempDir(),
        clock,
        logger: nullLogger,
      });
      const ctx = { db, clock, newId: randomUUID };
      runProfileMaintenance(ctx, nullLogger);
      const s = createProfileServices(ctx);
      expect(s.templates.get(V11_TEMPLATE).name).toBe('Weekly review');
      const task = s.tasks.get(V10_TASK);
      expect(task).toMatchObject({ seriesId: null, occurrenceDate: null, skippedAt: null });
      expect(s.projects.get(task.projectId)).toMatchObject({
        progressCancelled: 'exclude',
        progressSkipped: 'exclude',
      });
      db.close();
    });

    it('keeps profile v10 custom fields, and adds templates (schema v11)', async () => {
      const db = openDatabase(copy('profile-v10.db'));
      await migrate({
        db,
        migrations: profileMigrations,
        snapshotDir: tempDir(),
        clock,
        logger: nullLogger,
      });
      const ctx = { db, clock, newId: randomUUID };
      runProfileMaintenance(ctx, nullLogger);
      const s = createProfileServices(ctx);
      const task = s.tasks.get(V10_TASK);
      expect(task.customValues).toEqual({ [V10_FIELD]: 3 });
      const saved = s.templates.saveFromProject({
        projectId: task.projectId,
        name: 'Inbox copy',
        keepDates: false,
      });
      expect(s.templates.get(saved.id).content.tasks[0]).toMatchObject({
        title: 'Estimate me',
        fields: { f1: 3 },
      });
      db.close();
    });

    it('keeps app v1 profile names, including non-ASCII ones', async () => {
      const db = openDatabase(copy('app-v1.db'));
      await migrate({
        db,
        migrations: appMigrations,
        snapshotDir: tempDir(),
        clock,
        logger: nullLogger,
      });
      expect(db.prepare('SELECT display_name FROM profiles').all()).toEqual([
        { display_name: 'Ñora' },
      ]);
      db.close();
    });
  });
}
