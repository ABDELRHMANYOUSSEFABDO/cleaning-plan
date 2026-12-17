import type { LocalTime, Scan, Schedule } from '../entities.js';
import { addDays, dayKey, startOfDay } from '../time/calendar.js';

/**
 * A schedule describes *rules* ("Room 204, daily 09:00–10:00, Sara").
 * An occurrence is one concrete window on one calendar day. Everything the app
 * shows — due, done, overdue, missed — is derived from occurrences and scans;
 * nothing about "status" is stored, so it can never drift out of sync.
 */
export interface Occurrence {
  scheduleId: string;
  roomId: string;
  assignedTo: string;
  /** Calendar day in APP_TIMEZONE, "YYYY-MM-DD". */
  day: string;
  start: Date;
  end: Date;
}

export type OccurrenceStatus = 'upcoming' | 'due' | 'done' | 'overdue' | 'missed';

export interface ResolvedOccurrence extends Occurrence {
  status: OccurrenceStatus;
  scan: Pick<Scan, 'id' | 'userId' | 'scannedAt'> | null;
  /** The room was cleaned, but after the window closed. */
  late: boolean;
}

export interface CalendarRules {
  timeZone: string;
  /** Days that count for "weekdays" schedules, 0 = Sunday. Egypt: Sun–Thu. */
  workDays: readonly number[];
  /** A scan this many minutes before the window still counts for it. */
  earlyGraceMinutes: number;
}

const MINUTE = 60_000;

export function parseLocalTime(value: LocalTime): number {
  const match = /^([01]\d|2[0-3]):([0-5]\d)(?::00)?$/.exec(value);
  if (!match) throw new RangeError(`Invalid local time "${value}"`);
  return Number(match[1]) * 60 + Number(match[2]);
}

/** Day of week (0 = Sunday) of a calendar key — calendar arithmetic, no zone needed. */
export function weekdayOf(day: string): number {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function appliesOn(schedule: Pick<Schedule, 'frequency' | 'weekday'>, day: string, rules: CalendarRules): boolean {
  const dow = weekdayOf(day);
  switch (schedule.frequency) {
    case 'daily':
      return true;
    case 'weekdays':
      return rules.workDays.includes(dow);
    case 'weekly':
      return schedule.weekday === dow;
  }
}

/** Wall-clock "HH:MM" on `day` → absolute instant (DST-safe via startOfDay). */
export function localInstant(day: string, time: LocalTime, timeZone: string): Date {
  const midnight = startOfDay(day, timeZone);
  return new Date(midnight.getTime() + parseLocalTime(time) * MINUTE);
}

export function occurrenceOn(schedule: Schedule, day: string, rules: CalendarRules): Occurrence | null {
  if (!schedule.isActive || !appliesOn(schedule, day, rules)) return null;
  return {
    scheduleId: schedule.id,
    roomId: schedule.roomId,
    assignedTo: schedule.assignedTo,
    day,
    start: localInstant(day, schedule.windowStart, rules.timeZone),
    end: localInstant(day, schedule.windowEnd, rules.timeZone),
  };
}

/** All occurrences with `day` in [fromDay, toDay] (inclusive), ordered by start. */
export function occurrencesBetween(
  schedules: readonly Schedule[],
  fromDay: string,
  toDay: string,
  rules: CalendarRules,
): Occurrence[] {
  const out: Occurrence[] = [];
  for (let day = fromDay; day <= toDay; day = addDays(day, 1)) {
    for (const s of schedules) {
      const o = occurrenceOn(s, day, rules);
      if (o) out.push(o);
    }
  }
  return out.sort((a, b) => a.start.getTime() - b.start.getTime() || a.roomId.localeCompare(b.roomId));
}

type ScanLike = Pick<Scan, 'id' | 'roomId' | 'userId' | 'scannedAt'>;

/**
 * Pairs every occurrence with at most one scan, and every scan with at most one
 * occurrence. A scan counts for the window it falls in (with early grace); a
 * scan later the same day still counts, flagged as late. Earliest wins.
 */
export function resolveOccurrences(
  occurrences: readonly Occurrence[],
  scans: readonly ScanLike[],
  now: Date,
  rules: CalendarRules,
): ResolvedOccurrence[] {
  const byRoom = new Map<string, ScanLike[]>();
  for (const s of [...scans].sort((a, b) => a.scannedAt.getTime() - b.scannedAt.getTime())) {
    const list = byRoom.get(s.roomId) ?? [];
    list.push(s);
    byRoom.set(s.roomId, list);
  }
  const used = new Set<string>();
  const grace = rules.earlyGraceMinutes * MINUTE;

  const take = (o: Occurrence, from: number, to: number): ScanLike | null => {
    const hit = (byRoom.get(o.roomId) ?? []).find(
      (s) => !used.has(s.id) && s.scannedAt.getTime() >= from && s.scannedAt.getTime() <= to,
    );
    if (hit) used.add(hit.id);
    return hit ?? null;
  };

  // Pass 1: on-time scans for every occurrence. Pass 2: late scans the same day.
  const onTime = new Map<Occurrence, ScanLike>();
  for (const o of occurrences) {
    const s = take(o, o.start.getTime() - grace, o.end.getTime());
    if (s) onTime.set(o, s);
  }
  return occurrences.map((o) => {
    let scan = onTime.get(o) ?? null;
    let late = false;
    if (!scan) {
      const endOfDay = startOfDay(addDays(o.day, 1), rules.timeZone).getTime();
      scan = take(o, o.end.getTime() + 1, Math.min(endOfDay, now.getTime()));
      late = scan !== null;
    }
    const t = now.getTime();
    const status: OccurrenceStatus = scan
      ? 'done'
      : t < o.start.getTime()
        ? 'upcoming'
        : t < o.end.getTime()
          ? 'due'
          : o.day === dayKey(now, rules.timeZone)
            ? 'overdue'
            : 'missed';
    return { ...o, status, late, scan: scan ? { id: scan.id, userId: scan.userId, scannedAt: scan.scannedAt } : null };
  });
}

/** Which schedule (if any) a new scan of `roomId` by `userId` belongs to. */
export function scheduleForScan(
  schedules: readonly Schedule[],
  roomId: string,
  userId: string,
  scannedAt: Date,
  rules: CalendarRules,
): string | null {
  const day = dayKey(scannedAt, rules.timeZone);
  const candidates = schedules
    .filter((s) => s.roomId === roomId && s.assignedTo === userId)
    .map((s) => occurrenceOn(s, day, rules))
    .filter((o): o is Occurrence => o !== null);
  if (candidates.length === 0) return null;
  const t = scannedAt.getTime();
  const distance = (o: Occurrence) =>
    t < o.start.getTime() ? o.start.getTime() - t : t > o.end.getTime() ? t - o.end.getTime() : 0;
  return candidates.sort((a, b) => distance(a) - distance(b))[0]!.scheduleId;
}

export const STATUS_ORDER: Record<OccurrenceStatus, number> = { overdue: 0, due: 1, upcoming: 2, missed: 3, done: 4 };
