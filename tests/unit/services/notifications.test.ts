import { describe, expect, it } from 'vitest';
import { fireDue } from '../../../src/main/services/notifications';
import { setupProfile } from './setup';

/** Notices without their generated IDs. */
const withoutIds = (notices: { id: string }[]) => notices.map(({ id: _id, ...rest }) => rest);

// The test clock starts at 2026-03-10T09:00Z; London is on GMT (UTC+0) until 29 March.
const ZONE = 'Europe/London';
const at = (iso: string) => new Date(iso);

async function withReminder(dueDate = '2026-03-12', daysBefore = 0, time = '10:00') {
  const p = await setupProfile();
  const project = p.projects.create({ name: 'Home' });
  const task = p.tasks.create({ title: 'Pay rent', projectId: project.id, dueDate });
  p.reminders.add(task.id, { daysBefore, time }, ZONE);
  return { p, project, task };
}

describe('fireDue (L3.5, ADR-0029)', () => {
  it('fires a due reminder once, as a centre entry and a Windows notice', async () => {
    const { p, task } = await withReminder();
    expect(fireDue(p.ctx, at('2026-03-12T09:59:00Z'), ZONE).show).toEqual([]);

    const first = fireDue(p.ctx, at('2026-03-12T10:00:30Z'), ZONE);
    expect(withoutIds(first.show)).toEqual([
      { taskId: task.id, title: 'Pay rent', body: 'Due today in Home' },
    ]);
    expect(first.missedSummary).toBe(0);
    // The same moment again, as when the timer and opening the profile run together.
    expect(fireDue(p.ctx, at('2026-03-12T10:00:30Z'), ZONE).show).toEqual([]);
    expect(fireDue(p.ctx, at('2026-03-12T10:01:00Z'), ZONE).show).toEqual([]);
    expect(p.notifications.list({ limit: 10 })).toMatchObject([
      { kind: 'reminder', priority: 'normal', title: 'Pay rent', readAt: null, taskId: task.id },
    ]);
    expect(p.reminders.list(task.id)[0]).toMatchObject({ outcome: 'shown' });
  });

  it('says when the task is due', async () => {
    const tomorrow = await withReminder('2026-03-13', 1, '10:00');
    expect(fireDue(tomorrow.p.ctx, at('2026-03-12T10:00:00Z'), ZONE).show[0]?.body).toBe(
      'Due tomorrow in Home',
    );
    const later = await withReminder('2026-03-23', 7, '10:00');
    expect(fireDue(later.p.ctx, at('2026-03-16T10:00:00Z'), ZONE).show[0]?.body).toBe(
      'Due Mon 23 Mar in Home',
    );
  });

  it('lists reminders more than 10 minutes late as missed, with one summary and no notices', async () => {
    const p = await setupProfile();
    const project = p.projects.create({ name: 'Home' });
    for (const title of ['A', 'B', 'C', 'D', 'E']) {
      const task = p.tasks.create({ title, projectId: project.id, dueDate: '2026-03-12' });
      p.reminders.add(task.id, { daysBefore: 0, time: '10:00' }, ZONE);
    }
    // Katha was closed for two days.
    const result = fireDue(p.ctx, at('2026-03-14T10:00:00Z'), ZONE);
    expect(result.show).toEqual([]);
    expect(result.missedSummary).toBe(5);
    const entries = p.notifications.list({ limit: 10 });
    expect(entries).toHaveLength(5);
    // Overdue by then, so each one is high priority.
    expect(entries.every((n) => n.kind === 'missed' && n.priority === 'high')).toBe(true);
    expect(fireDue(p.ctx, at('2026-03-14T10:01:00Z'), ZONE).missedSummary).toBe(0);
  });

  it('marks reminders suppressed while Reminders is off, so switching it on brings no burst', async () => {
    const { p, task } = await withReminder();
    p.settings.update({ features: { reminders: false } });
    expect(fireDue(p.ctx, at('2026-03-12T10:00:00Z'), ZONE)).toEqual({
      show: [],
      missedSummary: 0,
    });
    expect(p.reminders.list(task.id)[0]).toMatchObject({ outcome: 'suppressed' });
    p.settings.update({ features: {} });
    expect(fireDue(p.ctx, at('2026-03-12T10:05:00Z'), ZONE).show).toEqual([]);
    expect(p.notifications.unreadCount()).toBe(0);
  });

  it('makes one overdue summary a day, after its time, when it is switched on', async () => {
    const p = await setupProfile();
    const project = p.projects.create({ name: 'Home' });
    for (const title of ['Late one', 'Late two']) {
      p.tasks.create({ title, projectId: project.id, dueDate: '2026-03-09' });
    }
    expect(fireDue(p.ctx, at('2026-03-10T09:30:00Z'), ZONE).show).toEqual([]);
    p.settings.update({
      notifications: {
        windows: true,
        overdueSummary: true,
        overdueTime: '09:00',
        defaultTime: '09:00',
      },
    });
    expect(fireDue(p.ctx, at('2026-03-10T08:59:00Z'), ZONE).show).toEqual([]);
    expect(withoutIds(fireDue(p.ctx, at('2026-03-10T09:30:00Z'), ZONE).show)).toEqual([
      {
        taskId: null,
        title: '2 tasks are overdue',
        body: 'Open My tasks to see them.',
      },
    ]);
    expect(fireDue(p.ctx, at('2026-03-10T18:00:00Z'), ZONE).show).toEqual([]);
    expect(fireDue(p.ctx, at('2026-03-11T09:30:00Z'), ZONE).show).toHaveLength(1);
    expect(p.notifications.list({ limit: 10 })[0]).toMatchObject({
      kind: 'overdue',
      priority: 'high',
    });
  });

  it('moves waiting reminders when the time zone changes', async () => {
    const { p, task } = await withReminder();
    fireDue(p.ctx, at('2026-03-11T00:00:00Z'), ZONE);
    expect(p.reminders.list(task.id)[0]?.fireAt).toBe('2026-03-12T10:00:00.000Z');
    // Travelling to New York (UTC-4 in March, after its change on 8 March).
    fireDue(p.ctx, at('2026-03-11T00:00:00Z'), 'America/New_York');
    expect(p.reminders.list(task.id)[0]?.fireAt).toBe('2026-03-12T14:00:00.000Z');
  });

  it('skips reminders of tasks in the trash', async () => {
    const { p, task } = await withReminder();
    p.trash.trashTask(task.id);
    expect(fireDue(p.ctx, at('2026-03-12T10:00:00Z'), ZONE).show).toEqual([]);
  });

  it('suppresses reminders of tasks in archived projects, so unarchiving brings no burst', async () => {
    const { p, project, task } = await withReminder();
    p.reminders.add(task.id, { daysBefore: 0, time: '18:00' }, ZONE);
    p.projects.archive(project.id);
    expect(fireDue(p.ctx, at('2026-03-12T10:00:00Z'), ZONE)).toEqual({
      show: [],
      missedSummary: 0,
    });
    expect(p.notifications.unreadCount()).toBe(0);
    expect(p.reminders.list(task.id)[0]).toMatchObject({ outcome: 'suppressed' });

    // Back from the archive: the passed one stays quiet, the later one fires as usual.
    p.projects.unarchive(project.id);
    expect(fireDue(p.ctx, at('2026-03-12T12:00:00Z'), ZONE).missedSummary).toBe(0);
    expect(withoutIds(fireDue(p.ctx, at('2026-03-12T18:00:00Z'), ZONE).show)).toEqual([
      { taskId: task.id, title: 'Pay rent', body: 'Due today in Home' },
    ]);
  });
});

describe('NotificationService (L3.6)', () => {
  it('counts unread entries, marks them read, and clears read ones', async () => {
    const { p } = await withReminder();
    fireDue(p.ctx, at('2026-03-12T10:00:00Z'), ZONE);
    const [entry] = p.notifications.list({ limit: 10 });
    expect(p.notifications.unreadCount()).toBe(1);
    expect(p.notifications.list({ unreadOnly: true, limit: 10 })).toHaveLength(1);
    p.notifications.markShown(entry!.id);
    expect(p.notifications.list({ limit: 10 })[0]?.shownAt).not.toBeNull();
    p.notifications.markRead('all');
    expect(p.notifications.unreadCount()).toBe(0);
    expect(p.notifications.clearRead()).toBe(1);
    expect(p.notifications.list({ limit: 10 })).toEqual([]);
  });

  it('lists unread high-priority entries first, then newest first', async () => {
    const p = await setupProfile();
    const project = p.projects.create({ name: 'Home' });
    const late = p.tasks.create({ title: 'Late', projectId: project.id, dueDate: '2026-03-10' });
    p.reminders.add(late.id, { daysBefore: 0, time: '09:00' }, ZONE);
    fireDue(p.ctx, at('2026-03-10T12:00:00Z'), ZONE);
    const soon = p.tasks.create({ title: 'Soon', projectId: project.id, dueDate: '2026-03-12' });
    p.reminders.add(soon.id, { daysBefore: 0, time: '10:00' }, ZONE);
    fireDue(p.ctx, at('2026-03-12T10:00:00Z'), ZONE);
    expect(p.notifications.list({ limit: 10 }).map((n) => n.title)).toEqual(['Late', 'Soon']);
    p.notifications.markRead([p.notifications.list({ limit: 10 })[0]!.id]);
    expect(p.notifications.list({ limit: 10 }).map((n) => n.title)).toEqual(['Soon', 'Late']);
  });
});
