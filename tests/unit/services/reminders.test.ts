import { describe, expect, it } from 'vitest';
import { COUNTED_TABLES } from '../../../src/main/backup/manifest';
import { expectAppError, setupProfile, statusOf } from './setup';

// The test clock starts at 2026-03-10T09:00Z. London is on GMT until 29 March.
const ZONE = 'Europe/London';

async function withTask(dueDate: string | null = '2026-03-12') {
  const p = await setupProfile();
  const project = p.projects.create({ name: 'Home' });
  const task = p.tasks.create({ title: 'Pay rent', projectId: project.id, dueDate });
  return { p, project, task };
}

describe('ReminderService (L3.5)', () => {
  it('computes when a reminder fires, in the local time zone', async () => {
    const { p, task } = await withTask();
    const [reminder] = p.reminders.add(task.id, { daysBefore: 1, time: '09:00' }, ZONE);
    expect(reminder).toMatchObject({
      daysBefore: 1,
      time: '09:00',
      fireAt: '2026-03-11T09:00:00.000Z',
      firedAt: null,
    });
  });

  it('needs a due date, refuses duplicates, and allows at most five', async () => {
    const none = await withTask(null);
    await expectAppError(
      () => none.p.reminders.add(none.task.id, { daysBefore: 0, time: '09:00' }, ZONE),
      'VALIDATION_FAILED',
    );
    const { p, task } = await withTask();
    p.reminders.add(task.id, { daysBefore: 0, time: '09:00' }, ZONE);
    await expectAppError(
      () => p.reminders.add(task.id, { daysBefore: 0, time: '09:00' }, ZONE),
      'CONFLICT',
    );
    for (const t of ['10:00', '11:00', '12:00', '13:00']) {
      p.reminders.add(task.id, { daysBefore: 0, time: t }, ZONE);
    }
    await expectAppError(
      () => p.reminders.add(task.id, { daysBefore: 0, time: '14:00' }, ZONE),
      'VALIDATION_FAILED',
    );
  });

  it('moves with the due date, and pauses while the task is closed', async () => {
    const { p, task } = await withTask();
    p.reminders.add(task.id, { daysBefore: 0, time: '08:00' }, ZONE);
    p.tasks.update({ id: task.id, dueDate: '2026-04-01' });
    // 1 April is in British Summer Time: 08:00 local is 07:00 UTC.
    expect(p.reminders.list(task.id)[0]?.fireAt).toBe('2026-04-01T07:00:00.000Z');
    p.tasks.setCompleted(task.id, true);
    expect(p.reminders.list(task.id)[0]?.fireAt).toBeNull();
    p.tasks.setCompleted(task.id, false);
    expect(p.reminders.list(task.id)[0]?.fireAt).toBe('2026-04-01T07:00:00.000Z');
    p.tasks.update({ id: task.id, dueDate: null });
    expect(p.reminders.list(task.id)[0]?.fireAt).toBeNull();
  });

  it('follows tasks moved by removing their status', async () => {
    const { p, project, task } = await withTask();
    const review = p.statuses.add({ projectId: project.id, name: 'Review', category: 'todo' });
    const shipped = p.statuses.add({ projectId: project.id, name: 'Shipped', category: 'done' });
    p.tasks.update({ id: task.id, statusId: review.id });
    p.reminders.add(task.id, { daysBefore: 0, time: '08:00' }, ZONE);
    expect(p.reminders.list(task.id)[0]?.fireAt).toBe('2026-03-12T08:00:00.000Z');

    // Open to closed: the reminder pauses.
    p.statuses.remove({ id: review.id, replacementStatusId: shipped.id });
    expect(p.reminders.list(task.id)[0]?.fireAt).toBeNull();

    // Closed to open: it waits for its moment again.
    p.statuses.remove({ id: shipped.id, replacementStatusId: statusOf(p, project.id, 'todo').id });
    expect(p.reminders.list(task.id)[0]?.fireAt).toBe('2026-03-12T08:00:00.000Z');
  });

  it('fires again when a fired reminder moves into the future', async () => {
    const { p, task } = await withTask('2026-03-10');
    const [r] = p.reminders.add(task.id, { daysBefore: 0, time: '08:00' }, ZONE);
    p.db.prepare("UPDATE reminders SET fired_at = 'x', outcome = 'shown' WHERE id = ?").run(r!.id);
    p.tasks.update({ id: task.id, dueDate: '2026-03-20' });
    expect(p.reminders.list(task.id)[0]).toMatchObject({
      fireAt: '2026-03-20T08:00:00.000Z',
      firedAt: null,
      outcome: null,
    });
  });

  it('stops waiting when its occurrence is skipped', async () => {
    const { p, task } = await withTask('2026-03-12');
    p.recurrence.setRepeat(task.id, {
      frequency: 'daily',
      interval: 1,
      mode: 'schedule',
      start: '2026-03-12',
    });
    p.reminders.add(task.id, { daysBefore: 0, time: '18:00' }, ZONE);
    expect(p.reminders.list(task.id)[0]?.fireAt).not.toBeNull();
    p.recurrence.skipOccurrence(task.id);
    expect(p.reminders.list(task.id)[0]?.fireAt).toBeNull();
  });

  it('removes a reminder', async () => {
    const { p, task } = await withTask();
    const [r] = p.reminders.add(task.id, { daysBefore: 0, time: '08:00' }, ZONE);
    expect(p.reminders.remove(r!.id)).toEqual([]);
  });

  it('gives occurrences of a repeating task the same reminders', async () => {
    const { p, task } = await withTask('2026-03-10');
    p.reminders.add(task.id, { daysBefore: 0, time: '18:00' }, ZONE);
    p.recurrence.setRepeat(task.id, {
      frequency: 'daily',
      interval: 1,
      mode: 'schedule',
      start: '2026-03-10',
    });
    p.recurrence.generate();
    const next = p.db
      .prepare("SELECT id FROM tasks WHERE occurrence_date = '2026-03-11'")
      .get() as { id: string };
    const [inherited] = p.reminders.list(next.id);
    expect(inherited).toMatchObject({ daysBefore: 0, time: '18:00' });
    expect(inherited?.fireAt).toMatch(/^2026-03-11T18:00/);
  });

  it('counts the new tables in backups and exports', () => {
    expect(COUNTED_TABLES).toEqual(expect.arrayContaining(['reminders', 'notifications']));
  });
});
