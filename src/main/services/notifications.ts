import type { AppNotification } from '@shared/domain';
import { isFeatureOn } from '@shared/features';
import { instantToZoned } from '@shared/local-time';
import { addDays } from '../domain/dates';
import type { ServiceContext } from './context';
import { ReminderService } from './reminders';
import { SettingsService } from './settings';

/** A reminder later than this is listed as missed, without a Windows notification. */
const MISSED_AFTER_MS = 10 * 60 * 1000;

/** What the main process shows as a Windows notification. */
export interface Notice {
  id: string;
  taskId: string | null;
  title: string;
  body: string;
}

interface NotificationRow {
  id: string;
  kind: AppNotification['kind'];
  priority: AppNotification['priority'];
  task_id: string | null;
  title: string;
  body: string;
  created_at: string;
  shown_at: string | null;
  read_at: string | null;
}

const toNotification = (row: NotificationRow): AppNotification => ({
  id: row.id,
  kind: row.kind,
  priority: row.priority,
  taskId: row.task_id,
  title: row.title,
  body: row.body,
  createdAt: row.created_at,
  shownAt: row.shown_at,
  readAt: row.read_at,
});

const shortDate = new Intl.DateTimeFormat('en-GB', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});

/** "Due today", "Due tomorrow", "Due Mon 23 Mar", or "Overdue since …", counted in the zone. */
function dueText(due: string, today: string): string {
  if (due === today) return 'Due today';
  if (due === addDays(today, 1)) return 'Due tomorrow';
  const [y, m, d] = due.split('-').map(Number) as [number, number, number];
  const label = shortDate.format(new Date(Date.UTC(y, m - 1, d))).replace(',', '');
  return due < today ? `Overdue since ${label}` : `Due ${label}`;
}

/** Settings kept for the scheduler only, not shown as preferences. */
function readKey(ctx: ServiceContext, key: string): string | null {
  const row = ctx.db.prepare('SELECT value_json FROM settings WHERE key = ?').get(key) as
    { value_json: string } | undefined;
  return row ? (JSON.parse(row.value_json) as string) : null;
}

function writeKey(ctx: ServiceContext, key: string, value: string, now: string): void {
  ctx.db
    .prepare(
      `INSERT INTO settings (key, value_json, updated_at) VALUES (?, ?, ?)
       ON CONFLICT (key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
    )
    .run(key, JSON.stringify(value), now);
}

/**
 * Turns due reminders into notifications, once each (L3.5, ADR-0029). A reminder is marked fired
 * in the same transaction that makes its entry, so a second check at the same moment finds
 * nothing. Late ones (Katha closed, the computer asleep) become "missed" entries with no
 * Windows notification; the caller shows one summary for them instead.
 */
export function fireDue(
  ctx: ServiceContext,
  now: Date,
  zone: string,
): { show: Notice[]; missedSummary: number } {
  const { db } = ctx;
  const nowIso = now.toISOString();
  const today = instantToZoned(nowIso, zone).date;
  const show: Notice[] = [];
  let missedSummary = 0;
  db.transaction(() => {
    if (readKey(ctx, 'remindersZone') !== zone) {
      new ReminderService(ctx).recomputeAll(zone);
      writeKey(ctx, 'remindersZone', zone, nowIso);
    }
    const settings = new SettingsService(ctx).get();
    const on = isFeatureOn(settings.features, 'reminders');
    const due = db
      .prepare(
        `SELECT r.id, r.task_id, r.fire_at, t.title, t.due_date, p.name AS project,
           p.archived_at IS NOT NULL AS archived
         FROM reminders r
         JOIN tasks t ON t.id = r.task_id AND t.deleted_at IS NULL
         JOIN projects p ON p.id = t.project_id AND p.deleted_at IS NULL
         WHERE r.fired_at IS NULL AND r.fire_at IS NOT NULL AND r.fire_at <= ?
         ORDER BY r.fire_at`,
      )
      .all(nowIso) as {
      id: string;
      task_id: string;
      fire_at: string;
      title: string;
      due_date: string;
      project: string;
      archived: 0 | 1;
    }[];
    const markFired = db.prepare(
      'UPDATE reminders SET fired_at = ?, outcome = ? WHERE id = ? AND fired_at IS NULL',
    );
    const insert = db.prepare(
      `INSERT INTO notifications (id, kind, priority, task_id, title, body, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const r of due) {
      // An archived project is put away: its reminders pass quietly, so unarchiving brings no burst.
      const quiet = !on || r.archived === 1;
      const late = now.getTime() - Date.parse(r.fire_at) > MISSED_AFTER_MS;
      const outcome = quiet ? 'suppressed' : late ? 'missed' : 'shown';
      if (markFired.run(nowIso, outcome, r.id).changes === 0) continue;
      if (quiet) continue;
      const id = ctx.newId();
      const body = `${dueText(r.due_date, today)} in ${r.project}`;
      if (late) {
        const priority = r.due_date <= today ? 'high' : 'normal';
        insert.run(id, 'missed', priority, r.task_id, r.title, body, nowIso);
        missedSummary += 1;
      } else {
        insert.run(id, 'reminder', 'normal', r.task_id, r.title, body, nowIso);
        show.push({ id, taskId: r.task_id, title: r.title, body });
      }
    }

    // The daily summary of overdue tasks, once a day after its time.
    const { overdueSummary, overdueTime } = settings.notifications;
    const local = instantToZoned(nowIso, zone);
    if (
      on &&
      overdueSummary &&
      local.time >= overdueTime &&
      readKey(ctx, 'overdueSummaryDate') !== today
    ) {
      writeKey(ctx, 'overdueSummaryDate', today, nowIso);
      const { n } = db
        .prepare(
          `SELECT count(*) AS n FROM tasks t
           JOIN project_statuses s ON s.id = t.status_id
           JOIN projects p ON p.id = t.project_id
           WHERE t.deleted_at IS NULL AND p.deleted_at IS NULL AND p.archived_at IS NULL
             AND s.category IN ('todo', 'in_progress') AND t.due_date < ?`,
        )
        .get(today) as { n: number };
      if (n > 0) {
        const id = ctx.newId();
        const title = n === 1 ? '1 task is overdue' : `${n} tasks are overdue`;
        const body = 'Open My tasks to see them.';
        insert.run(id, 'overdue', 'high', null, title, body, nowIso);
        show.push({ id, taskId: null, title, body });
      }
    }
  })();
  return { show, missedSummary };
}

/** The notification centre's entries (L3.6). */
export class NotificationService {
  constructor(private readonly ctx: ServiceContext) {}

  /** Unread first, high priority first among them, then newest first. */
  list({
    unreadOnly = false,
    limit,
  }: {
    unreadOnly?: boolean | undefined;
    limit: number;
  }): AppNotification[] {
    const rows = this.ctx.db
      .prepare(
        `SELECT * FROM notifications ${unreadOnly ? 'WHERE read_at IS NULL' : ''}
         ORDER BY read_at IS NOT NULL, (read_at IS NULL AND priority = 'high') DESC,
           created_at DESC, rowid DESC
         LIMIT ?`,
      )
      .all(limit) as NotificationRow[];
    return rows.map(toNotification);
  }

  unreadCount(): number {
    return (
      this.ctx.db
        .prepare('SELECT count(*) AS n FROM notifications WHERE read_at IS NULL')
        .get() as { n: number }
    ).n;
  }

  markRead(ids: string[] | 'all'): void {
    const now = new Date(this.ctx.clock()).toISOString();
    if (ids === 'all') {
      this.ctx.db.prepare('UPDATE notifications SET read_at = ? WHERE read_at IS NULL').run(now);
      return;
    }
    const mark = this.ctx.db.prepare(
      'UPDATE notifications SET read_at = ? WHERE id = ? AND read_at IS NULL',
    );
    this.ctx.db.transaction(() => {
      for (const id of ids) mark.run(now, id);
    })();
  }

  /** Called only from a Windows notification's own "show" event, never assumed (ADR-0029). */
  markShown(id: string): void {
    this.ctx.db
      .prepare('UPDATE notifications SET shown_at = ? WHERE id = ? AND shown_at IS NULL')
      .run(new Date(this.ctx.clock()).toISOString(), id);
  }

  /** Removes the entries already read; answers how many. */
  clearRead(): number {
    return this.ctx.db.prepare('DELETE FROM notifications WHERE read_at IS NOT NULL').run().changes;
  }
}
