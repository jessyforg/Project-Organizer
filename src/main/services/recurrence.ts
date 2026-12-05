import type { StatusCategory, Task } from '@shared/domain';
import {
  describeRule,
  MAX_DATES,
  nextAfterCompletion,
  nextOccurrence,
  occurrencesBetween,
  recurrenceRuleSchema,
  type RecurrenceRule,
  type ProjectedOccurrence,
  type SeriesInfo,
} from '@shared/recurrence';
import { addDays, localIsoDate } from '../domain/dates';
import { keyAfter } from '../domain/sort-keys';
import { AppError } from '../errors';
import { recordActivity } from './activity';
import { addStoredRules, recomputeReminders, storedRules } from './reminders';
import { notFound, nowIso, today, type ServiceContext } from './context';
import { TASK_SELECT, toTask, type TaskRow } from './rows';

interface SeriesRow {
  id: string;
  project_id: string;
  rule_json: string;
  title: string;
  description: string | null;
  priority: string | null;
  tag_ids_json: string;
  milestone_id: string | null;
  stopped_at: string | null;
  active_from: string;
  reminders_json: string;
}

/** The most upcoming dates the calendar asks for at once. */
const MAX_PROJECTED = 200;

const LIVE_SERIES = `
  SELECT s.* FROM task_series s JOIN projects p ON p.id = s.project_id
  WHERE s.deleted_at IS NULL AND s.stopped_at IS NULL
    AND p.deleted_at IS NULL AND p.archived_at IS NULL`;

function ruleOf(row: SeriesRow): RecurrenceRule {
  return recurrenceRuleSchema.parse(JSON.parse(row.rule_json));
}

function getTask(ctx: ServiceContext, id: string): Task {
  const row = ctx.db.prepare(`${TASK_SELECT} WHERE t.id = ? AND t.deleted_at IS NULL`).get(id) as
    TaskRow | undefined;
  if (!row) throw notFound('Task');
  return toTask(row);
}

/** The day before a date. */
function occurrencesYesterday(day: string): string {
  return addDays(day, -1);
}

function ledger(ctx: ServiceContext, seriesId: string): Set<string> {
  const rows = ctx.db
    .prepare('SELECT date FROM series_dates WHERE series_id = ?')
    .all(seriesId) as {
    date: string;
  }[];
  return new Set(rows.map((r) => r.date));
}

/** Whether the Recurring tasks feature is switched on (ADR-0027: a missing switch means on). */
function featureOn(ctx: ServiceContext): boolean {
  const row = ctx.db.prepare("SELECT value_json FROM settings WHERE key = 'features'").get() as
    { value_json: string } | undefined;
  if (!row) return true;
  try {
    return (JSON.parse(row.value_json) as Record<string, unknown>)['recurrence'] !== false;
  } catch {
    return true;
  }
}

/**
 * Makes the occurrence for a date: a task copied from the series, with its due date on that
 * date, and the date recorded in the ledger. A date already in the ledger is never made again.
 */
function makeOccurrence(ctx: ServiceContext, series: SeriesRow, date: string): boolean {
  const { db } = ctx;
  const inserted = db
    .prepare(
      "INSERT OR IGNORE INTO series_dates (series_id, date, outcome) VALUES (?, ?, 'generated')",
    )
    .run(series.id, date);
  if (inserted.changes === 0) return false;
  const status = db
    .prepare('SELECT id FROM project_statuses WHERE project_id = ? AND is_default = 1')
    .get(series.project_id) as { id: string } | undefined;
  if (!status) throw new Error('Project workflow is missing a default status');
  // A milestone or tag in the trash is left out, as a new task would leave it out.
  const milestoneLive =
    series.milestone_id !== null &&
    db
      .prepare('SELECT 1 FROM milestones WHERE id = ? AND deleted_at IS NULL')
      .get(series.milestone_id) !== undefined;
  const milestone = milestoneLive ? series.milestone_id : null;
  const last = db
    .prepare('SELECT max(sort_key) AS k FROM tasks WHERE project_id = ? AND parent_task_id IS NULL')
    .get(series.project_id) as { k: number | null };
  const id = ctx.newId();
  const now = nowIso(ctx);
  db.prepare(
    `INSERT INTO tasks (id, project_id, parent_task_id, status_id, title, description, priority,
       start_date, due_date, sort_key, completed_at, created_at, updated_at, milestone_id,
       series_id, occurrence_date)
     VALUES (?, ?, NULL, ?, ?, ?, ?, NULL, ?, ?, NULL, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    series.project_id,
    status.id,
    series.title,
    series.description,
    series.priority,
    date,
    keyAfter(last.k),
    now,
    now,
    milestone,
    series.id,
    date,
  );
  const tagIds = JSON.parse(series.tag_ids_json) as string[];
  const addTag = db.prepare(
    'INSERT OR IGNORE INTO task_tags (task_id, tag_id) SELECT ?, id FROM tags WHERE id = ?',
  );
  for (const tagId of tagIds) addTag.run(id, tagId);
  addStoredRules(ctx, id, series.reminders_json);
  recordActivity(ctx, {
    kind: 'task',
    id,
    projectId: series.project_id,
    title: series.title,
    action: 'created',
  });
  return true;
}

/**
 * Called inside the task update that closes an occurrence (done or cancelled). In completion
 * mode it makes the next occurrence, one interval after today, unless an open one exists.
 */
export function afterOccurrenceClosed(ctx: ServiceContext, taskId: string): void {
  const { db } = ctx;
  const task = db.prepare('SELECT series_id FROM tasks WHERE id = ?').get(taskId) as
    { series_id: string | null } | undefined;
  if (!task?.series_id || !featureOn(ctx)) return;
  const series = db.prepare(`${LIVE_SERIES} AND s.id = ?`).get(task.series_id) as
    SeriesRow | undefined;
  if (!series) return;
  const rule = ruleOf(series);
  if (rule.mode !== 'completion') return;
  const open = db
    .prepare(
      `SELECT 1 FROM tasks t JOIN project_statuses s ON s.id = t.status_id
       WHERE t.series_id = ? AND t.deleted_at IS NULL AND s.category IN ('todo', 'in_progress')`,
    )
    .get(series.id);
  if (open) return;
  const next = nextAfterCompletion(rule, today(ctx));
  if (next) makeOccurrence(ctx, series, next);
}

/**
 * A completion-based series with no open occurrence (completed while Recurring tasks was off, or
 * its open one deleted) gets its next occurrence: one interval after the last one closed, but
 * not before today.
 */
function repairCompletion(
  ctx: ServiceContext,
  series: SeriesRow,
  rule: RecurrenceRule,
  day: string,
): boolean {
  const { db } = ctx;
  const open = db
    .prepare(
      `SELECT 1 FROM tasks t JOIN project_statuses s ON s.id = t.status_id
       WHERE t.series_id = ? AND t.deleted_at IS NULL AND s.category IN ('todo', 'in_progress')`,
    )
    .get(series.id);
  if (open) return false;
  const last = db
    .prepare(
      `SELECT coalesce(completed_at, skipped_at, updated_at) AS closed FROM tasks
       WHERE series_id = ? ORDER BY occurrence_date DESC LIMIT 1`,
    )
    .get(series.id) as { closed: string } | undefined;
  const closedOn = last ? localIsoDate(new Date(last.closed)) : day;
  const done = ledger(ctx, series.id);
  let next = nextAfterCompletion(rule, closedOn);
  if (next !== null && next < day) next = day;
  for (let i = 0; next !== null && done.has(next) && i < MAX_DATES; i++) {
    next = nextAfterCompletion(rule, next);
  }
  return next !== null && !done.has(next) && makeOccurrence(ctx, series, next);
}

/**
 * Keeps a live series' copy in step with its latest occurrence, so an edited title, description,
 * priority, or tags carry on to the occurrences made after it.
 */
export function syncSeriesFromLatest(ctx: ServiceContext, taskId: string): void {
  const { db } = ctx;
  const row = db
    .prepare(
      `SELECT t.series_id, t.occurrence_date, t.title, t.description, t.priority,
         (SELECT json_group_array(tag_id) FROM task_tags WHERE task_id = t.id) AS tag_ids
       FROM tasks t WHERE t.id = ? AND t.deleted_at IS NULL`,
    )
    .get(taskId) as
    | {
        series_id: string | null;
        occurrence_date: string | null;
        title: string;
        description: string | null;
        priority: string | null;
        tag_ids: string;
      }
    | undefined;
  if (!row?.series_id || row.occurrence_date === null) return;
  const later = db
    .prepare(
      'SELECT 1 FROM tasks WHERE series_id = ? AND deleted_at IS NULL AND occurrence_date > ?',
    )
    .get(row.series_id, row.occurrence_date);
  if (later) return;
  db.prepare(
    `UPDATE task_series SET title = ?, description = ?, priority = ?, tag_ids_json = ?,
       updated_at = ? WHERE id = ? AND deleted_at IS NULL`,
  ).run(row.title, row.description, row.priority, row.tag_ids, nowIso(ctx), row.series_id);
}

/** Series come back from the archive or the trash without filling in the time away. */
export function resumeSeriesOfProject(ctx: ServiceContext, projectId: string): void {
  ctx.db
    .prepare('UPDATE task_series SET active_from = ? WHERE project_id = ?')
    .run(today(ctx), projectId);
}

/** Recurring tasks (L3.1–L3.3, ADR-0028). */
export class RecurrenceService {
  constructor(private readonly ctx: ServiceContext) {}

  /**
   * Makes a top-level task repeat, changes its rule, or (with null) stops the series. A task
   * that does not repeat yet becomes the first occurrence: its due date is the rule's start.
   * Occurrences are made by `generate`, which the channel runs straight after.
   */
  setRepeat(taskId: string, input: RecurrenceRule | null): Task {
    const { db } = this.ctx;
    const task = getTask(this.ctx, taskId);
    if (task.parentTaskId !== null) {
      throw new AppError('VALIDATION_FAILED', 'Only top-level tasks can repeat.');
    }
    const now = nowIso(this.ctx);
    const event = (action: 'repeat_set' | 'repeat_stopped', newValue?: string) =>
      recordActivity(this.ctx, {
        kind: 'task',
        id: task.id,
        projectId: task.projectId,
        title: task.title,
        action,
        ...(newValue ? { newValue } : {}),
      });
    db.transaction(() => {
      if (input === null) {
        if (task.seriesId === null) return;
        db.prepare(
          'UPDATE task_series SET stopped_at = ?, updated_at = ? WHERE id = ? AND stopped_at IS NULL',
        ).run(now, now, task.seriesId);
        event('repeat_stopped');
        return;
      }
      const rule = recurrenceRuleSchema.parse(input);
      if (task.seriesId !== null) {
        // A changed rule applies to occurrences made from now on.
        // A changed or resumed rule fills in nothing before today.
        db.prepare(
          `UPDATE task_series SET rule_json = ?, stopped_at = NULL, active_from = ?, updated_at = ?
           WHERE id = ?`,
        ).run(JSON.stringify(rule), today(this.ctx), now, task.seriesId);
        db.prepare('UPDATE task_series SET reminders_json = ? WHERE id = ?').run(
          JSON.stringify(storedRules(this.ctx, task.id)),
          task.seriesId,
        );
        db.prepare(
          "INSERT OR IGNORE INTO series_dates (series_id, date, outcome) VALUES (?, ?, 'generated')",
        ).run(task.seriesId, task.occurrenceDate ?? rule.start);
        event('repeat_set', describeRule(rule));
        return;
      }
      const seriesId = this.ctx.newId();
      db.prepare(
        `INSERT INTO task_series (id, project_id, rule_json, title, description, priority,
           tag_ids_json, milestone_id, active_from, created_at, updated_at, reminders_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        seriesId,
        task.projectId,
        JSON.stringify(rule),
        task.title,
        task.description,
        task.priority,
        JSON.stringify(task.tagIds),
        task.milestoneId,
        rule.start,
        now,
        now,
        JSON.stringify(storedRules(this.ctx, task.id)),
      );
      // The start date may not come after the new due date.
      const startDate =
        task.startDate !== null && task.startDate > rule.start ? null : task.startDate;
      db.prepare(
        `UPDATE tasks SET series_id = ?, occurrence_date = ?, due_date = ?, start_date = ?,
           updated_at = ? WHERE id = ?`,
      ).run(seriesId, rule.start, rule.start, startDate, now, task.id);
      recomputeReminders(this.ctx, task.id);
      db.prepare(
        "INSERT INTO series_dates (series_id, date, outcome) VALUES (?, ?, 'generated')",
      ).run(seriesId, rule.start);
      event('repeat_set', describeRule(rule));
    })();
    return getTask(this.ctx, taskId);
  }

  getSeries(seriesId: string): SeriesInfo {
    const row = this.ctx.db
      .prepare('SELECT * FROM task_series WHERE id = ? AND deleted_at IS NULL')
      .get(seriesId) as SeriesRow | undefined;
    if (!row) throw notFound('Repeating task');
    const rule = ruleOf(row);
    let nextDate: string | null = null;
    if (row.stopped_at === null && rule.mode === 'schedule') {
      const done = ledger(this.ctx, row.id);
      let after = today(this.ctx);
      for (let i = 0; i < MAX_DATES && nextDate === null; i++) {
        const next = nextOccurrence(rule, after);
        if (next === null) break;
        if (!done.has(next)) nextDate = next;
        after = next;
      }
    }
    return { id: row.id, rule, title: row.title, stoppedAt: row.stopped_at, nextDate };
  }

  /** Skips one occurrence: it gets the project's Cancelled status and is marked skipped. */
  skipOccurrence(taskId: string): Task {
    const { db } = this.ctx;
    const task = getTask(this.ctx, taskId);
    if (task.seriesId === null) {
      throw new AppError(
        'VALIDATION_FAILED',
        'Only an occurrence of a repeating task can be skipped.',
      );
    }
    const cancelled = db
      .prepare(
        "SELECT id FROM project_statuses WHERE project_id = ? AND category = 'cancelled' ORDER BY sort_key LIMIT 1",
      )
      .get(task.projectId) as { id: string } | undefined;
    if (!cancelled) {
      throw new AppError(
        'CONFLICT',
        "Add a Cancelled status to this project's workflow to skip occurrences.",
      );
    }
    const now = nowIso(this.ctx);
    db.transaction(() => {
      db.prepare(
        'UPDATE tasks SET status_id = ?, completed_at = NULL, skipped_at = ?, updated_at = ? WHERE id = ?',
      ).run(cancelled.id, now, now, task.id);
      // A skipped occurrence is closed, so its reminders stop waiting.
      recomputeReminders(this.ctx, taskId);
      recordActivity(this.ctx, {
        kind: 'task',
        id: task.id,
        projectId: task.projectId,
        title: task.title,
        action: 'skipped',
      });
      afterOccurrenceClosed(this.ctx, task.id);
    })();
    return getTask(this.ctx, taskId);
  }

  /**
   * Makes every missing schedule occurrence up to today, and the next one after today, for each
   * live series. At most 60 per series per run; the rest come on the next run. Returns how many
   * tasks were made. Running twice changes nothing: the ledger holds every date made.
   */
  generate(day = today(this.ctx)): number {
    if (!featureOn(this.ctx)) return 0;
    const { db } = this.ctx;
    return db.transaction(() => {
      let made = 0;
      const all = db.prepare(LIVE_SERIES).all() as SeriesRow[];
      for (const series of all) {
        const rule = ruleOf(series);
        if (rule.mode !== 'schedule') {
          if (repairCompletion(this.ctx, series, rule, day)) made++;
          continue;
        }
        const done = ledger(this.ctx, series.id);
        const from = series.active_from > rule.start ? series.active_from : rule.start;
        const due = occurrencesBetween(rule, from, day, Number.MAX_SAFE_INTEGER).filter(
          (date) => !done.has(date),
        );
        let count = 0;
        for (const date of due) {
          if (count >= MAX_DATES) break;
          if (makeOccurrence(this.ctx, series, date)) count++;
        }
        if (count < MAX_DATES && count === due.length) {
          const next = nextOccurrence(rule, day);
          if (next !== null && !done.has(next) && makeOccurrence(this.ctx, series, next)) count++;
        }
        made += count;
      }
      return made;
    })();
  }

  /**
   * The Recurring tasks switch (ADR-0027 rule 3). Switched off, the day is remembered; switched
   * back on, every schedule date from then until yesterday is recorded as skipped, with no task,
   * so the time it was off does not come back as a pile of overdue tasks.
   */
  onFeatureSwitched(on: boolean, day = today(this.ctx)): void {
    const { db } = this.ctx;
    const marker = db
      .prepare("SELECT value_json FROM settings WHERE key = 'recurrenceOffSince'")
      .get() as { value_json: string } | undefined;
    const now = nowIso(this.ctx);
    if (!on) {
      if (marker) return;
      db.prepare(
        "INSERT INTO settings (key, value_json, updated_at) VALUES ('recurrenceOffSince', ?, ?)",
      ).run(JSON.stringify(day), now);
      return;
    }
    if (!marker) return;
    const since = JSON.parse(marker.value_json) as string;
    const yesterday = occurrencesYesterday(day);
    db.transaction(() => {
      if (since <= yesterday) {
        const skip = db.prepare(
          "INSERT OR IGNORE INTO series_dates (series_id, date, outcome) VALUES (?, ?, 'skipped')",
        );
        for (const series of db.prepare(LIVE_SERIES).all() as SeriesRow[]) {
          const rule = ruleOf(series);
          if (rule.mode !== 'schedule') continue;
          for (const date of occurrencesBetween(rule, since, yesterday, Number.MAX_SAFE_INTEGER)) {
            skip.run(series.id, date);
          }
        }
      }
      db.prepare("DELETE FROM settings WHERE key = 'recurrenceOffSince'").run();
    })();
    this.generate(day);
  }

  /**
   * Schedule dates in a range that have no occurrence yet, for the calendar (L3.4): only dates
   * after the series' last handled date, so nothing already made or skipped appears twice.
   */
  projected(range: { from: string; to: string }): ProjectedOccurrence[] {
    if (!featureOn(this.ctx)) return [];
    const { db } = this.ctx;
    const out: ProjectedOccurrence[] = [];
    const rows = db
      .prepare(
        `SELECT s.*, p.name AS project_name, p.color AS project_color,
           (SELECT max(date) FROM series_dates d WHERE d.series_id = s.id) AS last_date,
           (SELECT t.id FROM tasks t WHERE t.series_id = s.id AND t.deleted_at IS NULL
             ORDER BY t.occurrence_date DESC LIMIT 1) AS latest_task
         FROM (${LIVE_SERIES}) s JOIN projects p ON p.id = s.project_id
         ORDER BY s.created_at, s.id`,
      )
      .all() as (SeriesRow & {
      project_name: string;
      project_color: string | null;
      last_date: string | null;
      latest_task: string | null;
    })[];
    for (const row of rows) {
      const rule = ruleOf(row);
      if (rule.mode !== 'schedule') continue;
      let from =
        row.last_date && row.last_date >= range.from ? addDays(row.last_date, 1) : range.from;
      if (row.active_from > from) from = row.active_from;
      if (from > range.to) continue;
      for (const date of occurrencesBetween(rule, from, range.to, MAX_PROJECTED - out.length)) {
        out.push({
          seriesId: row.id,
          title: row.title,
          projectId: row.project_id,
          projectName: row.project_name,
          projectColor: row.project_color,
          date,
          taskId: row.latest_task,
        });
      }
      if (out.length >= MAX_PROJECTED) break;
    }
    return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  }

  /** The category of an occurrence's status, for callers that check closing. */
  static closes(from: StatusCategory, to: StatusCategory): boolean {
    const closed = (c: StatusCategory) => c === 'done' || c === 'cancelled';
    return !closed(from) && closed(to);
  }
}
