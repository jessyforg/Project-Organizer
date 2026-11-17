import { describe, expect, it } from 'vitest';
import { COUNTED_TABLES } from '../../../src/main/backup/manifest';
import { setupProfile } from './setup';

describe('schema v12 (recurring tasks)', () => {
  it('starts tasks and projects without a series or progress rules', async () => {
    const p = await setupProfile();
    const project = p.projects.create({ name: 'Site' });
    const task = p.tasks.create({ title: 'Check', projectId: project.id });
    expect(task).toMatchObject({ seriesId: null, occurrenceDate: null, skippedAt: null });
    expect(p.projects.get(project.id)).toMatchObject({
      progressCancelled: 'exclude',
      progressSkipped: 'exclude',
    });
  });

  it('refuses a series on a subtask', async () => {
    const p = await setupProfile();
    const project = p.projects.create({ name: 'Site' });
    const parent = p.tasks.create({ title: 'Parent', projectId: project.id });
    const child = p.tasks.create({ title: 'Child', parentTaskId: parent.id });
    p.db
      .prepare(
        `INSERT INTO task_series (id, project_id, rule_json, title, created_at, updated_at)
         VALUES ('s1', ?, '{}', 'Check', 'x', 'x')`,
      )
      .run(project.id);
    expect(() =>
      p.db.prepare("UPDATE tasks SET series_id = 's1' WHERE id = ?").run(child.id),
    ).toThrow(/Only top-level tasks can repeat/);
  });

  it('counts the new tables in backups and exports', () => {
    expect(COUNTED_TABLES).toEqual(expect.arrayContaining(['task_series', 'series_dates']));
  });
});
