/**
 * Local dates and times in an IANA time zone, and the instants they stand for (L3.5, ADR-0029).
 * Only `Intl` is used, so no time-zone data ships with the app.
 */

const MINUTE = 60_000;

const formatters = new Map<string, Intl.DateTimeFormat>();
function formatter(zone: string): Intl.DateTimeFormat {
  let f = formatters.get(zone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    formatters.set(zone, f);
  }
  return f;
}

/** The zone's local wall-clock fields at an instant, as if they were UTC. */
function wallClock(ms: number, zone: string): number {
  const parts = Object.fromEntries(
    formatter(zone)
      .formatToParts(new Date(ms))
      .filter((p) => p.type !== 'literal')
      .map((p) => [p.type, Number(p.value)]),
  ) as Record<'year' | 'month' | 'day' | 'hour' | 'minute' | 'second', number>;
  return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
}

/** The zone's offset from UTC at an instant, in milliseconds. */
function offsetAt(ms: number, zone: string): number {
  return wallClock(ms, zone) - Math.floor(ms / 1000) * 1000;
}

function parseLocal(date: string, time: string): number {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const [h, min] = time.split(':').map(Number) as [number, number];
  return Date.UTC(y, m - 1, d, h, min);
}

/**
 * The instant a local date and time stands for. A time that a daylight-saving change skips
 * moves forward to the first valid minute; a time that happens twice uses the first one.
 */
export function zonedToInstant(date: string, time: string, zone: string): string {
  const local = parseLocal(date, time);
  // The offsets in force around that time: before and after any change on that day.
  const before = offsetAt(local - 12 * 60 * MINUTE, zone);
  const after = offsetAt(local + 12 * 60 * MINUTE, zone);
  const valid = [...new Set([before, after])]
    .map((offset) => local - offset)
    .filter((instant) => wallClock(instant, zone) === local)
    .sort((a, b) => a - b);
  if (valid.length > 0) return new Date(valid[0]!).toISOString();
  // Skipped by a change: the first minute after the gap, found by searching for the change.
  let lo = local - before;
  let hi = local - after;
  if (lo > hi) [lo, hi] = [hi, lo];
  while (hi - lo > MINUTE) {
    const mid = lo + Math.floor((hi - lo) / 2 / MINUTE) * MINUTE;
    if (offsetAt(mid, zone) === after) hi = mid;
    else lo = mid;
  }
  return new Date(offsetAt(lo, zone) === after ? lo : hi).toISOString();
}

/** The local date and time of an instant in a zone. */
export function instantToZoned(iso: string, zone: string): { date: string; time: string } {
  const text = new Date(wallClock(Date.parse(iso), zone)).toISOString();
  return { date: text.slice(0, 10), time: text.slice(11, 16) };
}

/** The user's time zone, as Windows reports it. */
export function currentZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/** The instant of a reminder: some days before a due date, at a local time. */
export function reminderMoment(
  due: string,
  daysBefore: number,
  time: string,
  zone: string,
): string {
  const [y, m, d] = due.split('-').map(Number) as [number, number, number];
  const day = new Date(Date.UTC(y, m - 1, d - daysBefore)).toISOString().slice(0, 10);
  return zonedToInstant(day, time, zone);
}
