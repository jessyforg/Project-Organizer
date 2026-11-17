import { describe, expect, it } from 'vitest';
import { COUNTED_TABLES } from '../../../src/main/backup/manifest';
import type { RecurrenceRule } from '../../../src/shared/recurrence';
import { expectAppError, setupProfile, statusOf } from './setup';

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
        `INSERT INTO task_series (id, project_id, rule_json, title, active_from, created_at, updated_at)
         VALUES ('s1', ?, '{}', 'Check', '2026-03-10', 'x', 'x')`,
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

// The test clock starts on 2026-03-10.
const daily = (start = '2026-03-10', extra: Partial<RecurrenceRule> = {}): RecurrenceRule => ({
  frequency: 'daily',
  interval: 1,
  mode: 'schedule',
  start,
  ...extra,
});

async function repeating(rule = daily()) {
  const p = await setupProfile();
  const project = p.projects.create({ name: 'Site' });
  const tag = p.tags.create({ name: 'Ops' });
  const milestone = p.milestones.create({ projectId: project.id, name: 'Launch' });
  const first = p.tasks.create({
    title: 'Check backups',
    projectId: project.id,
    priority: 'high',
    tagIds: [tag.id],
    milestoneId: milestone.id,
  });
  const task = p.recurrence.setRepeat(first.id, rule);
  const occurrences = () =>
    p.db
      .prepare(
        'SELECT id, occurrence_date AS date FROM tasks WHERE series_id = ? ORDER BY occurrence_date',
      )
      .all(task.seriesId) as { id: string; date: string }[];
  return { p, project, tag, milestone, task, occurrences };
}

describe('RecurrenceService', () => {
  it('makes a task the first occurrence, then generates each date once', async () => {
    const { p, task, occurrences } = await repeating();
    expect(task).toMatchObject({ occurrenceDate: '2026-03-10', dueDate: '2026-03-10' });
    expect(task.seriesId).not.toBeNull();
    expect(p.recurrence.generate()).toBe(1);
    expect(occurrences().map((o) => o.date)).toEqual(['2026-03-10', '2026-03-11']);
    expect(p.recurrence.generate()).toBe(0);
  });

  it('catches up missed days as overdue occurrences, copying the task', async () => {
    const { p, tag, milestone, occurrences } = await repeating();
    p.recurrence.generate();
    p.time.advanceDays(3);
    expect(p.recurrence.generate()).toBe(3);
    expect(occurrences().map((o) => o.date)).toEqual([
      '2026-03-10',
      '2026-03-11',
      '2026-03-12',
      '2026-03-13',
      '2026-03-14',
    ]);
    const latest = p.tasks.get(occurrences().at(-1)!.id);
    expect(latest).toMatchObject({
      title: 'Check backups',
      priority: 'high',
      tagIds: [tag.id],
      milestoneId: milestone.id,
      dueDate: '2026-03-14',
      statusCategory: 'todo',
    });
  });

  it('makes at most 60 occurrences of a series in one run', async () => {
    const { p, occurrences } = await repeating(daily('2025-11-30'));
    expect(p.recurrence.generate()).toBe(60);
    expect(p.recurrence.generate()).toBe(41);
    expect(occurrences()).toHaveLength(102);
  });

  it('never remakes an occurrence deleted for good', async () => {
    const { p, occurrences } = await repeating();
    p.recurrence.generate();
    const tomorrow = occurrences()[1]!;
    const { batchId } = p.trash.trashTask(tomorrow.id);
    p.trash.deletePermanently(batchId);
    expect(p.recurrence.generate()).toBe(0);
    expect(occurrences().map((o) => o.date)).toEqual(['2026-03-10']);
  });

  it('after completion: exactly one next occurrence, even when reopened and completed again', async () => {
    const { p, task, occurrences } = await repeating(
      daily('2026-03-10', { mode: 'completion', interval: 2 }),
    );
    expect(p.recurrence.generate()).toBe(0);
    p.tasks.setCompleted(task.id, true);
    expect(occurrences().map((o) => o.date)).toEqual(['2026-03-10', '2026-03-12']);
    p.tasks.setCompleted(task.id, false);
    p.tasks.setCompleted(task.id, true);
    expect(occurrences()).toHaveLength(2);
  });

  it('skips an occurrence: cancelled, marked, and recorded', async () => {
    const { p, task } = await repeating();
    const skipped = p.recurrence.skipOccurrence(task.id);
    expect(skipped.statusCategory).toBe('cancelled');
    expect(skipped.skippedAt).not.toBeNull();
    expect(p.activity.forItem({ kind: 'task', id: task.id, limit: 10 })[0]?.action).toBe('skipped');
  });

  it('refuses to skip without a Cancelled status', async () => {
    const { p, project, task } = await repeating();
    const cancelled = statusOf(p, project.id, 'cancelled');
    p.statuses.remove({
      id: cancelled.id,
      replacementStatusId: statusOf(p, project.id, 'todo').id,
    });
    await expectAppError(() => p.recurrence.skipOccurrence(task.id), 'CONFLICT');
  });

  it('stops repeating and keeps the occurrences', async () => {
    const { p, task, occurrences } = await repeating();
    p.recurrence.generate();
    p.recurrence.setRepeat(task.id, null);
    p.time.advanceDays(5);
    expect(p.recurrence.generate()).toBe(0);
    expect(occurrences()).toHaveLength(2);
  });

  it('makes nothing for archived projects; a trashed project takes its series along', async () => {
    const { p, project, occurrences } = await repeating();
    p.projects.archive(project.id);
    p.time.advanceDays(2);
    expect(p.recurrence.generate()).toBe(0);
    p.projects.unarchive(project.id);
    const { batchId } = p.trash.trashProject(project.id);
    expect(p.recurrence.generate()).toBe(0);
    p.trash.restore(batchId);
    expect(p.recurrence.generate()).toBeGreaterThan(0);
    expect(occurrences().length).toBeGreaterThan(1);
  });

  it('refuses to repeat a subtask', async () => {
    const p = await setupProfile();
    const parent = p.tasks.create({ title: 'Parent' });
    const child = p.tasks.create({ title: 'Child', parentTaskId: parent.id });
    await expectAppError(() => p.recurrence.setRepeat(child.id, daily()), 'VALIDATION_FAILED');
  });
});

describe('the Recurring tasks switch', () => {
  it('makes nothing while off, and skips the days it was off', async () => {
    const { p, occurrences } = await repeating();
    p.recurrence.generate();
    p.settings.update({ features: { recurrence: false } });
    p.time.advanceDays(3);
    expect(p.recurrence.generate()).toBe(0);
    p.settings.update({ features: {} });
    // 03-10 and 03-11 were made before; 03-12 and 03-13 were skipped; today's and tomorrow's come.
    expect(occurrences().map((o) => o.date)).toEqual([
      '2026-03-10',
      '2026-03-11',
      '2026-03-13',
      '2026-03-14',
    ]);
    const skipped = p.db
      .prepare("SELECT date FROM series_dates WHERE outcome = 'skipped' ORDER BY date")
      .all() as { date: string }[];
    expect(skipped.map((s) => s.date)).toEqual(['2026-03-12']);
  });

  it('counts live series as the data the feature keeps', async () => {
    const { p } = await repeating();
    expect(p.features.usage().recurrence).toBe(1);
  });
});

describe('progress rules per project (L6.11)', () => {
  it('saves the rules and applies them to project and milestone progress', async () => {
    const { p, project, milestone, task } = await repeating();
    p.recurrence.generate();
    p.recurrence.skipOccurrence(task.id);
    // One skipped occurrence and one open one, both in the milestone.
    expect(p.projects.progress(project.id)).toMatchObject({ done: 0, total: 1 });
    const updated = p.projects.update({ id: project.id, progressSkipped: 'done' });
    expect(updated.progressSkipped).toBe('done');
    expect(p.projects.progress(project.id)).toMatchObject({ done: 1, total: 2 });
    const m = p.milestones.list(project.id).find((x) => x.id === milestone.id)!;
    expect(m.progress).toMatchObject({ done: 1, total: 2 });
  });
});

describe('upcoming occurrences for the calendar (L3.4)', () => {
  it('lists the schedule dates not made yet, with the series and its project', async () => {
    const { p, project, occurrences } = await repeating();
    p.recurrence.generate();
    const upcoming = p.recurrence.projected({ from: '2026-03-01', to: '2026-03-14' });
    expect(upcoming.map((u) => u.date)).toEqual(['2026-03-12', '2026-03-13', '2026-03-14']);
    expect(upcoming[0]).toMatchObject({
      title: 'Check backups',
      projectId: project.id,
      projectName: 'Site',
      taskId: occurrences().at(-1)!.id,
    });
  });

  it('lists nothing while Recurring tasks is off', async () => {
    const { p } = await repeating();
    p.settings.update({ features: { recurrence: false } });
    expect(p.recurrence.projected({ from: '2026-03-01', to: '2026-03-31' })).toEqual([]);
  });
});

describe('review fixes (stage 2)', () => {
  const weeklyMon = (start: string): RecurrenceRule => ({
    frequency: 'weekly',
    interval: 1,
    weekdays: [1],
    mode: 'schedule',
    start,
  });

  it('a changed rule makes no past occurrences', async () => {
    // 2026-03-10 is a Tuesday; the series started on Monday 2026-01-05.
    const { p, task, occurrences } = await repeating(weeklyMon('2026-01-05'));
    while (p.recurrence.generate() > 0);
    const before = occurrences().length;
    p.recurrence.setRepeat(task.id, { ...weeklyMon('2026-01-05'), weekdays: [2] });
    p.recurrence.generate();
    const added = occurrences()
      .slice(before)
      .map((o) => o.date);
    expect(added.every((d) => d >= '2026-03-10')).toBe(true);
  });

  it('resuming a stopped series makes no occurrences for the stopped time', async () => {
    const { p, task, occurrences } = await repeating();
    p.recurrence.generate();
    p.recurrence.setRepeat(task.id, null);
    p.time.advanceDays(10);
    p.recurrence.setRepeat(task.id, daily('2026-03-10'));
    p.recurrence.generate();
    expect(occurrences().map((o) => o.date)).toEqual([
      '2026-03-10',
      '2026-03-11',
      '2026-03-20',
      '2026-03-21',
    ]);
  });

  it('an unarchived or restored project makes no occurrences for the time away', async () => {
    const { p, project, occurrences } = await repeating();
    p.recurrence.generate();
    p.projects.archive(project.id);
    p.time.advanceDays(5);
    p.projects.unarchive(project.id);
    p.recurrence.generate();
    expect(occurrences().map((o) => o.date)).toEqual([
      '2026-03-10',
      '2026-03-11',
      '2026-03-15',
      '2026-03-16',
    ]);
    const { batchId } = p.trash.trashProject(project.id);
    p.time.advanceDays(5);
    p.trash.restore(batchId);
    p.recurrence.generate();
    expect(
      occurrences()
        .map((o) => o.date)
        .slice(-2),
    ).toEqual(['2026-03-20', '2026-03-21']);
  });

  it('moving an occurrence takes its series to the new project', async () => {
    const { p, task, occurrences } = await repeating();
    const other = p.projects.create({ name: 'Other' });
    p.tasks.move({ id: task.id, projectId: other.id });
    p.time.advanceDays(2);
    p.recurrence.generate();
    const latest = p.tasks.get(occurrences().at(-1)!.id);
    expect(latest.projectId).toBe(other.id);
    expect(latest.milestoneId).toBeNull();
  });

  it('repairs a completion series left without an open occurrence', async () => {
    const { p, task, occurrences } = await repeating(
      daily('2026-03-10', { mode: 'completion', interval: 2 }),
    );
    p.settings.update({ features: { recurrence: false } });
    p.tasks.setCompleted(task.id, true);
    p.settings.update({ features: {} });
    expect(occurrences()).toHaveLength(2);
    expect(occurrences()[1]!.date).toBe('2026-03-12');
  });

  it('carries edits of the latest occurrence to later ones', async () => {
    const { p, occurrences } = await repeating();
    p.recurrence.generate();
    const latest = occurrences().at(-1)!;
    const tag = p.tags.create({ name: 'Garden' });
    p.tasks.update({ id: latest.id, title: 'Check offsite backups', priority: 'urgent' });
    p.tags.setTaskTags(latest.id, [tag.id]);
    p.time.advanceDays(1);
    p.recurrence.generate();
    const next = p.tasks.get(occurrences().at(-1)!.id);
    expect(next).toMatchObject({
      title: 'Check offsite backups',
      priority: 'urgent',
      tagIds: [tag.id],
    });
  });

  it('a reopened skipped occurrence is no longer marked skipped', async () => {
    const { p, project, task } = await repeating();
    p.recurrence.skipOccurrence(task.id);
    const reopened = p.tasks.update({ id: task.id, statusId: statusOf(p, project.id, 'todo').id });
    expect(reopened.task.skippedAt).toBeNull();
  });
});
