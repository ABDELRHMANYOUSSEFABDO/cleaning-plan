import { describe, expect, it } from 'vitest';
import type { Schedule } from '../../src/domain/entities.js';
import { checklistSummary, proofCsv, type ProofRow } from '../../src/domain/reports/proof.js';
import { assertPlausibleScanTime, normaliseChecklist, parseQrPayload, qrPayload } from '../../src/domain/scans/rules.js';
import {
  appliesOn,
  localInstant,
  occurrencesBetween,
  resolveOccurrences,
  scheduleForScan,
  weekdayOf,
  type CalendarRules,
} from '../../src/domain/schedule/occurrences.js';

const rules: CalendarRules = { timeZone: 'Africa/Cairo', workDays: [0, 1, 2, 3, 4], earlyGraceMinutes: 15 };

const schedule = (over: Partial<Schedule> = {}): Schedule => ({
  id: 's1',
  roomId: 'room-a',
  assignedTo: 'sara',
  frequency: 'daily',
  weekday: null,
  windowStart: '09:00',
  windowEnd: '10:00',
  isActive: true,
  ...over,
});

// 2026-12-16 is a Wednesday. Cairo is UTC+2 in December.
const at = (local: string) => new Date(`${local}+02:00`);
const scan = (id: string, local: string, roomId = 'room-a') => ({ id, roomId, userId: 'sara', scannedAt: at(local) });

describe('schedule occurrences', () => {
  it('knows the weekday of a calendar key', () => {
    expect(weekdayOf('2026-12-16')).toBe(3);
    expect(weekdayOf('2026-12-19')).toBe(6);
  });

  it('applies daily, weekday (Sun–Thu) and weekly rules', () => {
    expect(appliesOn(schedule(), '2026-12-19', rules)).toBe(true);
    expect(appliesOn(schedule({ frequency: 'weekdays' }), '2026-12-17', rules)).toBe(true); // Thursday
    expect(appliesOn(schedule({ frequency: 'weekdays' }), '2026-12-18', rules)).toBe(false); // Friday
    expect(appliesOn(schedule({ frequency: 'weekly', weekday: 3 }), '2026-12-16', rules)).toBe(true);
    expect(appliesOn(schedule({ frequency: 'weekly', weekday: 3 }), '2026-12-17', rules)).toBe(false);
  });

  it('turns a local window into absolute instants in the zone', () => {
    expect(localInstant('2026-12-16', '09:00', 'Africa/Cairo').toISOString()).toBe('2026-12-16T07:00:00.000Z');
  });

  it('expands schedules into ordered occurrences and skips inactive ones', () => {
    const list = occurrencesBetween(
      [schedule(), schedule({ id: 's2', windowStart: '07:00', windowEnd: '08:00' }), schedule({ id: 'off', isActive: false })],
      '2026-12-16',
      '2026-12-17',
      rules,
    );
    expect(list.map((o) => `${o.day} ${o.scheduleId}`)).toEqual(['2026-12-16 s2', '2026-12-16 s1', '2026-12-17 s2', '2026-12-17 s1']);
  });
});

describe('resolving occurrences against scans', () => {
  const occ = occurrencesBetween([schedule()], '2026-12-16', '2026-12-16', rules);

  it('is upcoming before the window, due inside it, overdue after it (today), missed on past days', () => {
    expect(resolveOccurrences(occ, [], at('2026-12-16T08:00:00'), rules)[0]!.status).toBe('upcoming');
    expect(resolveOccurrences(occ, [], at('2026-12-16T09:30:00'), rules)[0]!.status).toBe('due');
    expect(resolveOccurrences(occ, [], at('2026-12-16T10:30:00'), rules)[0]!.status).toBe('overdue');
    expect(resolveOccurrences(occ, [], at('2026-12-17T08:00:00'), rules)[0]!.status).toBe('missed');
  });

  it('counts a scan inside the window, or within the early grace', () => {
    const r1 = resolveOccurrences(occ, [scan('x', '2026-12-16T09:40:00')], at('2026-12-16T12:00:00'), rules)[0]!;
    expect(r1).toMatchObject({ status: 'done', late: false });
    const r2 = resolveOccurrences(occ, [scan('x', '2026-12-16T08:50:00')], at('2026-12-16T12:00:00'), rules)[0]!;
    expect(r2.status).toBe('done');
    const r3 = resolveOccurrences(occ, [scan('x', '2026-12-16T08:30:00')], at('2026-12-16T12:00:00'), rules)[0]!;
    expect(r3.status).toBe('overdue');
  });

  it('flags a scan after the window (same day) as late but done', () => {
    const r = resolveOccurrences(occ, [scan('x', '2026-12-16T13:00:00')], at('2026-12-16T14:00:00'), rules)[0]!;
    expect(r).toMatchObject({ status: 'done', late: true });
  });

  it('never uses one scan for two windows, and ignores other rooms', () => {
    const two = occurrencesBetween([schedule(), schedule({ id: 's2', windowStart: '09:30', windowEnd: '11:00' })], '2026-12-16', '2026-12-16', rules);
    const r = resolveOccurrences(two, [scan('x', '2026-12-16T09:45:00'), scan('other', '2026-12-16T09:45:00', 'room-b')], at('2026-12-16T12:00:00'), rules);
    expect(r.map((o) => o.status).sort()).toEqual(['done', 'overdue']);
  });

  it('links a new scan to the nearest window of that room and assignee', () => {
    const schedules = [schedule(), schedule({ id: 'evening', windowStart: '18:00', windowEnd: '19:00' })];
    expect(scheduleForScan(schedules, 'room-a', 'sara', at('2026-12-16T17:30:00'), rules)).toBe('evening');
    expect(scheduleForScan(schedules, 'room-a', 'sara', at('2026-12-16T09:10:00'), rules)).toBe('s1');
    expect(scheduleForScan(schedules, 'room-a', 'someone-else', at('2026-12-16T09:10:00'), rules)).toBeNull();
  });
});

describe('scan rules', () => {
  const token = 'a'.repeat(48);

  it('round-trips the printed QR payload and rejects anything else', () => {
    expect(parseQrPayload(qrPayload(token))).toBe(token);
    expect(parseQrPayload(` ${token} `)).toBe(token);
    expect(() => parseQrPayload('https://evil.example')).toThrow(/not a room QR/);
    expect(() => parseQrPayload(`CPM1:${'z'.repeat(48)}`)).toThrow();
  });

  it('accepts small clock skew and week-old offline scans only', () => {
    const now = new Date('2026-12-16T10:00:00Z');
    expect(() => assertPlausibleScanTime(new Date('2026-12-16T10:04:00Z'), now)).not.toThrow();
    expect(() => assertPlausibleScanTime(new Date('2026-12-16T10:06:00Z'), now)).toThrow(/future/);
    expect(() => assertPlausibleScanTime(new Date('2026-12-08T10:00:00Z'), now)).toThrow(/older than 7 days/);
  });

  it('keeps only template checklist items, in template order', () => {
    const out = normaliseChecklist(['Bins', 'Floor'], [{ label: 'Floor', done: true }, { label: 'Hacked', done: true }]);
    expect(out).toEqual([{ label: 'Bins', done: false }, { label: 'Floor', done: true }]);
  });
});

describe('proof export', () => {
  const row: ProofRow = {
    scanId: '0b9c',
    roomName: '=HYPERLINK("x")',
    floor: 1,
    staffName: 'Sara, "S"',
    scannedAt: new Date('2026-12-16T07:30:00Z'),
    syncedAt: new Date('2026-12-16T07:31:00Z'),
    source: 'offline',
    late: false,
    checklist: [{ label: 'Bins', done: true }, { label: 'Floor', done: false }],
    photoSha256: null,
    auditHash: 'f'.repeat(64),
  };

  it('writes CSV with local time, escapes quotes and blocks formula injection', () => {
    const [header, line] = proofCsv([row], 'Africa/Cairo').trim().split('\r\n');
    expect(header).toContain('scanned_at_local');
    expect(line).toContain("'=HYPERLINK");
    expect(line).toContain('"Sara, ""S"""');
    expect(line).toContain('16/12/2026 09:30');
    expect(checklistSummary(row.checklist)).toBe('1/2');
  });
});
