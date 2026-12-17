import type { ChainVerification, DateRange, PageRequest, Principal, Profile, Room, Schedule } from '../../domain/entities.js';
import { Errors } from '../../domain/errors.js';
import { proofCsv, type ProofRow } from '../../domain/reports/proof.js';
import { occurrencesBetween, resolveOccurrences, type ResolvedOccurrence } from '../../domain/schedule/occurrences.js';
import { addDays, dayKey, dayRange, startOfDay } from '../../domain/time/calendar.js';
import { assertAdmin } from '../guards.js';
import type { AppSettings, AuditFilter, Clock, Repositories, ScanWithNames, UnitOfWork } from '../ports.js';
import type { RoomStatus } from './room.service.js';
import { roomStatus } from './room.service.js';

export interface ProofRenderer {
  pdf(input: { title: string; subtitle: string; rows: readonly ProofRow[]; chain: ChainVerification; timeZone: string; generatedAt: Date }): Promise<Buffer>;
}

export interface OccurrenceView extends ResolvedOccurrence {
  roomName: string;
  floor: number;
  assigneeName: string;
}

export interface Summary {
  cleaningsToday: number;
  overdueNow: number;
  dueNow: number;
  doneToday: number;
  plannedToday: number;
  staffOnDuty: number;
  missedLast7Days: number;
  overdue: OccurrenceView[];
  floors: { floor: number; rooms: { id: string; name: string; status: RoomStatus; assigneeName: string | null }[] }[];
}

export interface OverdueGroup {
  scheduleId: string;
  roomId: string;
  roomName: string;
  floor: number;
  assigneeName: string;
  window: string;
  missed: { day: string; start: Date; end: Date; status: 'overdue' | 'missed' }[];
  lateCount: number;
}

const MINUTE = 60_000;

export class ReportService {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
    private readonly settings: AppSettings,
    private readonly renderer: ProofRenderer,
  ) {}

  async summary(principal: Principal): Promise<Summary> {
    assertAdmin(principal);
    const now = this.clock.now();
    const tz = this.settings.timeZone;
    const today = dayKey(now, tz);
    const weekAgo = addDays(today, -7);
    const { rooms, schedules, staff, scans } = await this.load(principal, {
      from: startOfDay(weekAgo, tz),
      to: dayRange(now, tz).to,
    });

    const view = this.decorate(rooms, staff);
    const todayOcc = view(resolveOccurrences(occurrencesBetween(schedules, today, today, this.settings), scans, now, this.settings));
    const pastOcc = resolveOccurrences(occurrencesBetween(schedules, weekAgo, addDays(today, -1), this.settings), scans, now, this.settings);
    const todayRange = dayRange(now, tz);
    const scansToday = scans.filter((s) => s.scannedAt >= todayRange.from && s.scannedAt < todayRange.to);

    const onDuty = new Set<string>();
    for (const o of todayOcc) if (o.start <= now && now < o.end) onDuty.add(o.assignedTo);
    for (const s of scansToday) if (now.getTime() - s.scannedAt.getTime() < 60 * MINUTE) onDuty.add(s.userId);

    const names = new Map(staff.map((p) => [p.id, p.name]));
    const floors = new Map<number, Summary['floors'][number]['rooms']>();
    for (const room of rooms.filter((r) => r.isActive).sort((a, b) => a.floor - b.floor || a.name.localeCompare(b.name))) {
      const mine = todayOcc.filter((o) => o.roomId === room.id);
      const assignee = schedules.find((s) => s.roomId === room.id && s.isActive)?.assignedTo;
      const list = floors.get(room.floor) ?? [];
      list.push({ id: room.id, name: room.name, status: roomStatus(mine), assigneeName: assignee ? (names.get(assignee) ?? null) : null });
      floors.set(room.floor, list);
    }

    return {
      cleaningsToday: scansToday.length,
      overdueNow: todayOcc.filter((o) => o.status === 'overdue').length,
      dueNow: todayOcc.filter((o) => o.status === 'due').length,
      doneToday: todayOcc.filter((o) => o.status === 'done').length,
      plannedToday: todayOcc.length,
      staffOnDuty: onDuty.size,
      missedLast7Days: pastOcc.filter((o) => o.status === 'missed').length,
      overdue: todayOcc.filter((o) => o.status === 'overdue'),
      floors: [...floors].map(([floor, list]) => ({ floor, rooms: list })),
    };
  }

  /** Overdue (today) and missed (past) windows, grouped per schedule. */
  async overdue(principal: Principal, range: DateRange): Promise<OverdueGroup[]> {
    assertAdmin(principal);
    const now = this.clock.now();
    const tz = this.settings.timeZone;
    const fromDay = dayKey(range.from, tz);
    const toDay = dayKey(new Date(Math.min(range.to.getTime() - 1, now.getTime())), tz);
    const { rooms, schedules, staff, scans } = await this.load(principal, {
      from: startOfDay(fromDay, tz),
      to: startOfDay(addDays(toDay, 1), tz),
    });
    const resolved = this.decorate(rooms, staff)(
      resolveOccurrences(occurrencesBetween(schedules, fromDay, toDay, this.settings), scans, now, this.settings),
    );

    const groups = new Map<string, OverdueGroup>();
    for (const o of resolved) {
      const isMiss = o.status === 'overdue' || o.status === 'missed';
      if (!isMiss && !o.late) continue;
      const s = schedules.find((x) => x.id === o.scheduleId)!;
      const g = groups.get(o.scheduleId) ?? {
        scheduleId: o.scheduleId,
        roomId: o.roomId,
        roomName: o.roomName,
        floor: o.floor,
        assigneeName: o.assigneeName,
        window: `${s.windowStart}–${s.windowEnd}`,
        missed: [],
        lateCount: 0,
      };
      if (isMiss) g.missed.push({ day: o.day, start: o.start, end: o.end, status: o.status as 'overdue' | 'missed' });
      else g.lateCount += 1;
      groups.set(o.scheduleId, g);
    }
    return [...groups.values()].sort((a, b) => b.missed.length - a.missed.length || a.floor - b.floor || a.roomName.localeCompare(b.roomName));
  }

  async auditTrail(principal: Principal, filter: AuditFilter, page: PageRequest) {
    assertAdmin(principal);
    return this.uow.run(principal, (r) => r.audit.list(filter, page));
  }

  async verifyChain(principal: Principal): Promise<ChainVerification> {
    assertAdmin(principal);
    return this.uow.run(principal, (r) => r.audit.verify());
  }

  /** Proof of cleaning for a room (or all rooms) and period, as CSV or PDF. */
  async proof(principal: Principal, input: { roomId?: string; range: DateRange; format: 'csv' | 'pdf' }) {
    assertAdmin(principal);
    const now = this.clock.now();
    const tz = this.settings.timeZone;
    const { scans, room, schedules, hashes, chain } = await this.uow.run(principal, async (r) => {
      const room = input.roomId ? await r.rooms.findById(input.roomId) : null;
      if (input.roomId && !room) throw Errors.notFound('Room');
      const scans = await r.scans.listAll({ roomId: input.roomId, range: input.range });
      return {
        room,
        scans,
        schedules: await r.schedules.list(input.roomId ? { roomId: input.roomId } : {}),
        hashes: await r.audit.latestHashForScans(scans.map((s) => s.id)),
        chain: await r.audit.verify(),
      };
    });

    const lateIds = this.lateScanIds(schedules, scans, input.range, now);
    const rows: ProofRow[] = scans
      .slice()
      .sort((a, b) => a.scannedAt.getTime() - b.scannedAt.getTime())
      .map((s) => ({
        scanId: s.id,
        roomName: s.roomName,
        floor: s.floor,
        staffName: s.userName,
        scannedAt: s.scannedAt,
        syncedAt: s.syncedAt,
        source: s.source,
        late: lateIds.has(s.id),
        checklist: s.checklist,
        photoSha256: s.photoSha256,
        auditHash: hashes.get(s.id) ?? null,
      }));

    const label = room ? `${room.name} · floor ${room.floor}` : 'All rooms';
    const period = `${dayKey(input.range.from, tz)} → ${dayKey(new Date(input.range.to.getTime() - 1), tz)}`;
    const slug = (room?.name ?? 'all-rooms').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const filename = `proof-${slug}-${dayKey(input.range.from, tz)}`;

    if (input.format === 'csv') {
      return { filename: `${filename}.csv`, contentType: 'text/csv; charset=utf-8', body: Buffer.from(proofCsv(rows, tz), 'utf8') };
    }
    const body = await this.renderer.pdf({
      title: `Proof of cleaning — ${label}`,
      subtitle: period,
      rows,
      chain,
      timeZone: tz,
      generatedAt: now,
    });
    return { filename: `${filename}.pdf`, contentType: 'application/pdf', body };
  }

  private lateScanIds(schedules: readonly Schedule[], scans: readonly ScanWithNames[], range: DateRange, now: Date): Set<string> {
    const tz = this.settings.timeZone;
    const occ = occurrencesBetween(schedules, dayKey(range.from, tz), dayKey(new Date(range.to.getTime() - 1), tz), this.settings);
    return new Set(resolveOccurrences(occ, scans, now, this.settings).filter((o) => o.late && o.scan).map((o) => o.scan!.id));
  }

  private load(principal: Principal, range: DateRange) {
    return this.uow.run(principal, async (r: Repositories) => {
      const [rooms, schedules, staff, scans] = await Promise.all([
        r.rooms.listAll(),
        r.schedules.list({ activeOnly: true }),
        r.profiles.listStaff(),
        r.scans.listAll({ range }),
      ]);
      return { rooms: rooms as Room[], schedules, staff, scans };
    });
  }

  private decorate(rooms: readonly Room[], staff: readonly Profile[]) {
    const roomById = new Map(rooms.map((r) => [r.id, r]));
    const names = new Map(staff.map((p) => [p.id, p.name]));
    return (list: ResolvedOccurrence[]): OccurrenceView[] =>
      list.map((o) => ({
        ...o,
        roomName: roomById.get(o.roomId)?.name ?? 'Unknown room',
        floor: roomById.get(o.roomId)?.floor ?? 0,
        assigneeName: names.get(o.assignedTo) ?? 'Unknown',
      }));
  }
}
