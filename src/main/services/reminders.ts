import type { Reminder, ReminderRule } from '@shared/domain';
import { currentZone, reminderMoment } from '@shared/local-time';
import { reminderRuleSchema } from '@shared/schemas';
import { AppError } from '../errors';
import { notFound, nowIso, type ServiceContext } from './context';

/** At most this many reminders on one task. */
export const MAX_REMINDERS = 5;

interface ReminderRow {
  id: string;
  task_id: string;
  days_before: number;
  local_time: string;
  zone: string;
  fire_at: string | null;
  fired_at: string | null;
  outcome: Reminder['outcome'];
}

/** A rule as a series keeps it, with the time zone it was set in. */
export interface StoredRule extends ReminderRule {
  zone: string;
}

const toReminder = (row: ReminderRow): Reminder => ({
  id: row.id,
  daysBefore: row.days_before,
  time: row.local_time,
  fireAt: row.fire_at,
  firedAt: row.fired_at,
  outcome: row.outcome,
});

/**
 * Recomputes when a task's reminders fire (L3.5), each in the time zone it was set in. A reminder
 * waits (no moment) while its task has no due date, is closed, or is in the trash. One that
 * already fired fires again only when its new moment is in the future (ADR-0029).
 */
export function recomputeReminders(ctx: ServiceContext, taskId: string, zone?: string): void {
  const { db } = ctx;
  const task = db
    .prepare(
      `SELECT t.due_date, t.deleted_at, s.category FROM tasks t
       JOIN project_statuses s ON s.id = t.status_id WHERE t.id = ?`,
    )
    .get(taskId) as
    { due_date: string | null; deleted_at: string | null; category: string } | undefined;
  if (!task) return;
  const open = task.category === 'todo' || task.category === 'in_progress';
  const now = nowIso(ctx);
  const rows = db.prepare('SELECT * FROM reminders WHERE task_id = ?').all(taskId) as ReminderRow[];
  const update = db.prepare(
    'UPDATE reminders SET zone = ?, fire_at = ?, fired_at = ?, outcome = ? WHERE id = ?',
  );
  for (const row of rows) {
    const rowZone = zone ?? row.zone;
    const moment =
      open && task.due_date !== null && task.deleted_at === null
        ? reminderMoment(task.due_date, row.days_before, row.local_time, rowZone)
        : null;
    if (row.fired_at === null) {
      update.run(rowZone, moment, null, null, row.id);
    } else if (moment !== null && moment > now && moment !== row.fire_at) {
      update.run(rowZone, moment, null, null, row.id);
    } else if (rowZone !== row.zone) {
      update.run(rowZone, row.fire_at, row.fired_at, row.outcome, row.id);
    }
  }
}

/** The task's reminder rules, as a series stores them. */
export function storedRules(ctx: ServiceContext, taskId: string): StoredRule[] {
  const rows = ctx.db
    .prepare(
      'SELECT days_before, local_time, zone FROM reminders WHERE task_id = ? ORDER BY days_before DESC, local_time',
    )
    .all(taskId) as Pick<ReminderRow, 'days_before' | 'local_time' | 'zone'>[];
  return rows.map((r) => ({ daysBefore: r.days_before, time: r.local_time, zone: r.zone }));
}

/** Gives a new occurrence its series' reminders. */
export function addStoredRules(ctx: ServiceContext, taskId: string, rulesJson: string): void {
  const insert = ctx.db.prepare(
    `INSERT OR IGNORE INTO reminders (id, task_id, days_before, local_time, zone, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  );
  const now = nowIso(ctx);
  for (const rule of JSON.parse(rulesJson) as StoredRule[]) {
    insert.run(ctx.newId(), taskId, rule.daysBefore, rule.time, rule.zone, now);
  }
  recomputeReminders(ctx, taskId);
}

/** A series takes the reminders of its latest occurrence, so later occurrences get them too. */
function syncSeriesReminders(ctx: ServiceContext, taskId: string): void {
  const { db } = ctx;
  const row = db
    .prepare('SELECT series_id, occurrence_date FROM tasks WHERE id = ? AND deleted_at IS NULL')
    .get(taskId) as { series_id: string | null; occurrence_date: string | null } | undefined;
  if (!row?.series_id || row.occurrence_date === null) return;
  const later = db
    .prepare(
      'SELECT 1 FROM tasks WHERE series_id = ? AND deleted_at IS NULL AND occurrence_date > ?',
    )
    .get(row.series_id, row.occurrence_date);
  if (later) return;
  db.prepare('UPDATE task_series SET reminders_json = ? WHERE id = ?').run(
    JSON.stringify(storedRules(ctx, taskId)),
    row.series_id,
  );
}

/** Reminders before a task's due date (L3.5, ADR-0029). */
export class ReminderService {
  constructor(private readonly ctx: ServiceContext) {}

  list(taskId: string): Reminder[] {
    const rows = this.ctx.db
      .prepare(
        'SELECT * FROM reminders WHERE task_id = ? ORDER BY days_before DESC, local_time, created_at',
      )
      .all(taskId) as ReminderRow[];
    return rows.map(toReminder);
  }

  add(taskId: string, input: ReminderRule, zone: string = currentZone()): Reminder[] {
    const rule = reminderRuleSchema.parse(input);
    const { db } = this.ctx;
    db.transaction(() => {
      const task = db
        .prepare('SELECT due_date FROM tasks WHERE id = ? AND deleted_at IS NULL')
        .get(taskId) as { due_date: string | null } | undefined;
      if (!task) throw notFound('Task');
      if (task.due_date === null) {
        throw new AppError('VALIDATION_FAILED', 'Add a due date first.');
      }
      const existing = this.list(taskId);
      if (existing.some((r) => r.daysBefore === rule.daysBefore && r.time === rule.time)) {
        throw new AppError('CONFLICT', 'This task already has that reminder.');
      }
      if (existing.length >= MAX_REMINDERS) {
        throw new AppError(
          'VALIDATION_FAILED',
          `A task can have at most ${MAX_REMINDERS} reminders.`,
        );
      }
      db.prepare(
        `INSERT INTO reminders (id, task_id, days_before, local_time, zone, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      ).run(this.ctx.newId(), taskId, rule.daysBefore, rule.time, zone, nowIso(this.ctx));
      recomputeReminders(this.ctx, taskId);
      syncSeriesReminders(this.ctx, taskId);
    })();
    return this.list(taskId);
  }

  remove(id: string): Reminder[] {
    const { db } = this.ctx;
    const row = db.prepare('SELECT task_id FROM reminders WHERE id = ?').get(id) as
      { task_id: string } | undefined;
    if (!row) throw notFound('Reminder');
    db.transaction(() => {
      db.prepare('DELETE FROM reminders WHERE id = ?').run(id);
      syncSeriesReminders(this.ctx, row.task_id);
    })();
    return this.list(row.task_id);
  }

  recompute(taskId: string, zone?: string): void {
    recomputeReminders(this.ctx, taskId, zone);
  }

  /** After the computer's time zone changes: every reminder that has not fired moves with it. */
  recomputeAll(zone: string): void {
    const { db } = this.ctx;
    const ids = db
      .prepare('SELECT DISTINCT task_id FROM reminders WHERE fired_at IS NULL')
      .all() as { task_id: string }[];
    db.transaction(() => {
      for (const { task_id } of ids) recomputeReminders(this.ctx, task_id, zone);
    })();
  }
}
