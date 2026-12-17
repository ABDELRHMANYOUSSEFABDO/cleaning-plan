/**
 * Time-zone aware calendar helpers built on Intl only (no dependencies).
 * Formatters are cached per zone because constructing Intl objects is the
 * expensive part.
 */
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string): Intl.DateTimeFormat {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    formatters.set(timeZone, f);
  }
  return f;
}

interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

function zonedParts(date: Date, timeZone: string): ZonedParts {
  const out: Record<string, number> = {};
  for (const p of formatter(timeZone).formatToParts(date)) {
    if (p.type !== 'literal') out[p.type] = Number(p.value);
  }
  return out as unknown as ZonedParts;
}

/** Offset of `timeZone` from UTC at `date`, in ms (Cairo winter → +7_200_000). */
export function zoneOffsetMs(date: Date, timeZone: string): number {
  const p = zonedParts(date, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Calendar day in the zone, e.g. "2026-12-16". */
export function dayKey(date: Date, timeZone: string): string {
  const p = zonedParts(date, timeZone);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

export function monthKey(date: Date, timeZone: string): string {
  return dayKey(date, timeZone).slice(0, 7);
}

/** ISO week, keyed by its Monday: "2026-12-14". */
export function weekKey(date: Date, timeZone: string): string {
  const key = dayKey(date, timeZone);
  const [y, m, d] = key.split('-').map(Number) as [number, number, number];
  const utc = new Date(Date.UTC(y, m - 1, d));
  const isoDow = (utc.getUTCDay() + 6) % 7; // Monday = 0
  return new Date(utc.getTime() - isoDow * DAY).toISOString().slice(0, 10);
}

/** The instant a calendar day starts in the zone (handles DST shifts). */
export function startOfDay(key: string, timeZone: string): Date {
  const [y, m, d] = key.split('-').map(Number) as [number, number, number];
  const guess = Date.UTC(y, m - 1, d);
  const first = guess - zoneOffsetMs(new Date(guess), timeZone);
  const second = guess - zoneOffsetMs(new Date(first), timeZone);
  return new Date(second);
}

export function addDays(key: string, days: number): string {
  const [y, m, d] = key.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d) + days * DAY).toISOString().slice(0, 10);
}

/** [start of today, start of tomorrow) in the zone. */
export function dayRange(date: Date, timeZone: string): { from: Date; to: Date } {
  const key = dayKey(date, timeZone);
  return { from: startOfDay(key, timeZone), to: startOfDay(addDays(key, 1), timeZone) };
}

export function weekRange(date: Date, timeZone: string): { from: Date; to: Date } {
  const monday = weekKey(date, timeZone);
  return { from: startOfDay(monday, timeZone), to: startOfDay(addDays(monday, 7), timeZone) };
}

export const minutesBetween = (a: Date, b: Date): number => Math.max(0, (b.getTime() - a.getTime()) / MINUTE);
