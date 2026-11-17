import { z } from 'zod';

/**
 * Repeat rules for recurring tasks (L3.1–L3.3, ADR-0028). Dates are local ISO dates
 * (YYYY-MM-DD) with no time of day, so daylight saving never moves an occurrence.
 */
export const FREQUENCIES = ['daily', 'weekly', 'monthly', 'yearly'] as const;
export type Frequency = (typeof FREQUENCIES)[number];
export const REPEAT_MODES = ['schedule', 'completion'] as const;
export type RepeatMode = (typeof REPEAT_MODES)[number];

const isoDate = z.iso.date();

export const recurrenceRuleSchema = z
  .strictObject({
    frequency: z.enum(FREQUENCIES),
    interval: z.number().int().min(1).max(99),
    /** Weekly only: 0 = Sunday … 6 = Saturday. Empty or missing: the start date's weekday. */
    weekdays: z.array(z.number().int().min(0).max(6)).max(7).optional(),
    mode: z.enum(REPEAT_MODES),
    /** The first occurrence, and the anchor every later one counts from. */
    start: isoDate,
    /** The last date allowed, inclusive. */
    end: isoDate.nullable().optional(),
  })
  .refine((r) => !r.end || r.end >= r.start, 'The end date must be on or after the start.');

export type RecurrenceRule = z.output<typeof recurrenceRuleSchema>;

/** A schedule date of a repeating task that has no occurrence yet (L3.4, for the calendar). */
export interface ProjectedOccurrence {
  seriesId: string;
  title: string;
  projectId: string;
  projectName: string;
  projectColor: string | null;
  date: string;
  /** The series' latest occurrence, which opens when the entry is chosen. */
  taskId: string | null;
}

/** One series, as the editor and the calendar need it. */
export interface SeriesInfo {
  id: string;
  rule: RecurrenceRule;
  title: string;
  stoppedAt: string | null;
  /** The next schedule date not yet made, or null (completion mode, stopped, or ended). */
  nextDate: string | null;
}

/** The most dates any one call lists, so a long-forgotten series cannot freeze the app. */
export const MAX_DATES = 60;
/** A safety stop for date loops (about 270 years of daily dates). */
const MAX_STEPS = 100_000;

// ---------- Date arithmetic on YYYY-MM-DD, through UTC so no time zone applies ----------

function parts(date: string): [number, number, number] {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return [y, m, d];
}

function format(y: number, m: number, d: number): string {
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function toUtc(date: string): number {
  const [y, m, d] = parts(date);
  return Date.UTC(y, m - 1, d);
}

function fromUtc(ms: number): string {
  const t = new Date(ms);
  return format(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

/** A date some days later (or earlier, when negative). */
export function plusDays(date: string, days: number): string {
  return fromUtc(toUtc(date) + days * 86_400_000);
}

/** 0 = Sunday … 6 = Saturday. */
export function weekday(date: string): number {
  return new Date(toUtc(date)).getUTCDay();
}

function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** The given day of a month, or its last day when the month is shorter. */
function clampedDay(y: number, m: number, day: number): string {
  return format(y, m, Math.min(day, daysInMonth(y, m)));
}

/** Months after a year and month, normalised. */
function plusMonths(y: number, m: number, months: number): [number, number] {
  const index = y * 12 + (m - 1) + months;
  return [Math.floor(index / 12), (index % 12) + 1];
}

/** Monday of the week a date is in (weeks start on Monday). */
function mondayOf(date: string): string {
  return plusDays(date, -((weekday(date) + 6) % 7));
}

function weekdaysOf(rule: RecurrenceRule): number[] {
  const chosen = rule.weekdays && rule.weekdays.length > 0 ? rule.weekdays : [weekday(rule.start)];
  // In week order from Monday.
  return [...new Set(chosen)].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
}

/** Every schedule date from the start, in order, until the end (if any). */
function* scheduleDates(rule: RecurrenceRule): Generator<string> {
  const end = rule.end ?? null;
  const within = (date: string) => end === null || date <= end;
  if (rule.frequency === 'daily') {
    for (let k = 0; k < MAX_STEPS; k++) {
      const date = plusDays(rule.start, k * rule.interval);
      if (!within(date)) return;
      yield date;
    }
    return;
  }
  if (rule.frequency === 'weekly') {
    const days = weekdaysOf(rule);
    const firstMonday = mondayOf(rule.start);
    for (let k = 0; k < MAX_STEPS; k++) {
      const monday = plusDays(firstMonday, k * 7 * rule.interval);
      for (const day of days) {
        const date = plusDays(monday, (day + 6) % 7);
        if (date < rule.start) continue;
        if (!within(date)) return;
        yield date;
      }
    }
    return;
  }
  const [y0, m0, d0] = parts(rule.start);
  const step = rule.frequency === 'monthly' ? rule.interval : rule.interval * 12;
  for (let k = 0; k < MAX_STEPS; k++) {
    const [y, m] = plusMonths(y0, m0, k * step);
    const date = clampedDay(y, m, d0);
    if (!within(date)) return;
    yield date;
  }
}

/** Schedule dates in [from, to], in order, at most `limit`. */
export function occurrencesBetween(
  rule: RecurrenceRule,
  from: string,
  to: string,
  limit = MAX_DATES,
): string[] {
  const out: string[] = [];
  for (const date of scheduleDates(rule)) {
    if (date > to || out.length >= limit) break;
    if (date >= from) out.push(date);
  }
  return out;
}

/** The first schedule date after a day, or null when the rule has ended. */
export function nextOccurrence(rule: RecurrenceRule, after: string): string | null {
  for (const date of scheduleDates(rule)) if (date > after) return date;
  return null;
}

/** In completion mode: the next date, one interval after the day it was completed. */
export function nextAfterCompletion(rule: RecurrenceRule, completedOn: string): string | null {
  let date: string;
  if (rule.frequency === 'daily') date = plusDays(completedOn, rule.interval);
  else if (rule.frequency === 'weekly') date = plusDays(completedOn, rule.interval * 7);
  else {
    const [y, m, d] = parts(completedOn);
    const [ny, nm] = plusMonths(
      y,
      m,
      rule.frequency === 'monthly' ? rule.interval : rule.interval * 12,
    );
    date = clampedDay(ny, nm, d);
  }
  return rule.end && date > rule.end ? null : date;
}

// ---------- Descriptions ----------

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];
const UNIT: Record<Frequency, [string, string]> = {
  daily: ['day', 'days'],
  weekly: ['week', 'weeks'],
  monthly: ['month', 'months'],
  yearly: ['year', 'years'],
};

function list(items: string[]): string {
  if (items.length <= 1) return items.join('');
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(', ')}, and ${items.at(-1)}`;
}

/** "1 Mar 2027". */
export function formatRuleDate(date: string): string {
  const [y, m, d] = parts(date);
  return `${d} ${MONTH_SHORT[m - 1]} ${y}`;
}

/** A sentence-case description, such as "Every 2 weeks on Mon and Thu until 1 Mar 2027". */
export function describeRule(rule: RecurrenceRule): string {
  const [one, many] = UNIT[rule.frequency];
  let text = rule.interval === 1 ? `Every ${one}` : `Every ${rule.interval} ${many}`;
  if (rule.mode === 'completion') {
    text += ' after completion';
  } else if (rule.frequency === 'weekly') {
    text += ` on ${list(weekdaysOf(rule).map((d) => WEEKDAY_SHORT[d]!))}`;
  } else if (rule.frequency === 'monthly') {
    const day = parts(rule.start)[2];
    text += day >= 29 ? ` on day ${day} (or the last day)` : ` on day ${day}`;
  } else if (rule.frequency === 'yearly') {
    const [, m, d] = parts(rule.start);
    text +=
      m === 2 && d === 29 ? ' on 29 Feb (28 Feb in other years)' : ` on ${d} ${MONTH_SHORT[m - 1]}`;
  }
  if (rule.end) text += ` until ${formatRuleDate(rule.end)}`;
  return text;
}
