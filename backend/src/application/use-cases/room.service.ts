import type { Principal, Profile, Room, Schedule } from '../../domain/entities.js';
import { Errors } from '../../domain/errors.js';
import {
  occurrencesBetween,
  resolveOccurrences,
  STATUS_ORDER,
  type OccurrenceStatus,
  type ResolvedOccurrence,
} from '../../domain/schedule/occurrences.js';
import { dayKey, dayRange } from '../../domain/time/calendar.js';
import { assertAdmin } from '../guards.js';
import type {
  AppSettings,
  Clock,
  NewRoom,
  NewSchedule,
  RoomPatch,
  RoomWithFingerprint,
  RoomWithToken,
  SchedulePatch,
  UnitOfWork,
} from '../ports.js';

export type RoomStatus = 'due' | 'done' | 'overdue' | 'upcoming' | 'off';

export interface MyRoom extends RoomWithFingerprint {
  status: RoomStatus;
  today: ResolvedOccurrence[];
  /** The window that matters right now: the open/next one, else the last one. */
  window: { start: Date; end: Date } | null;
}

export interface AdminRoom extends RoomWithToken {
  schedules: (Schedule & { assigneeName: string })[];
}

/** One room, one status: the most urgent of today's windows. */
export function roomStatus(today: readonly ResolvedOccurrence[]): RoomStatus {
  if (today.length === 0) return 'off';
  const worst = [...today].sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status])[0]!.status;
  const map: Record<OccurrenceStatus, RoomStatus> = {
    overdue: 'overdue', missed: 'overdue', due: 'due', upcoming: 'upcoming', done: 'done',
  };
  return map[worst];
}

export class RoomService {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
    private readonly settings: AppSettings,
  ) {}

  /** Rooms assigned to the caller with today's due status. */
  async myRooms(principal: Principal): Promise<MyRoom[]> {
    const now = this.clock.now();
    const today = dayKey(now, this.settings.timeZone);
    const { rooms, schedules, scans } = await this.uow.run(principal, async (r) => ({
      rooms: await r.rooms.listAssignedTo(principal.userId),
      schedules: await r.schedules.list({ assignedTo: principal.userId, activeOnly: true }),
      scans: await r.scans.listAll({ userId: principal.userId, range: dayRange(now, this.settings.timeZone) }),
    }));
    const resolved = resolveOccurrences(occurrencesBetween(schedules, today, today, this.settings), scans, now, this.settings);

    return rooms
      .map((room) => {
        const mine = resolved.filter((o) => o.roomId === room.id);
        const focus =
          mine.find((o) => o.status === 'due' || o.status === 'overdue') ??
          mine.find((o) => o.status === 'upcoming') ??
          mine.at(-1);
        return {
          ...room,
          status: roomStatus(mine),
          today: mine,
          window: focus ? { start: focus.start, end: focus.end } : null,
        };
      })
      .sort(
        (a, b) =>
          rank(a.status) - rank(b.status) ||
          (a.window?.start.getTime() ?? Infinity) - (b.window?.start.getTime() ?? Infinity) ||
          a.floor - b.floor ||
          a.name.localeCompare(b.name),
      );
  }

  async listAll(principal: Principal): Promise<AdminRoom[]> {
    assertAdmin(principal);
    return this.uow.run(principal, async (r) => {
      const [rooms, schedules, staff] = await Promise.all([r.rooms.listAll(), r.schedules.list(), r.profiles.listStaff()]);
      const names = new Map(staff.map((p) => [p.id, p.name]));
      return rooms.map((room) => ({
        ...room,
        schedules: schedules
          .filter((s) => s.roomId === room.id)
          .map((s) => ({ ...s, assigneeName: names.get(s.assignedTo) ?? 'Unknown' })),
      }));
    });
  }

  async listStaff(principal: Principal): Promise<Profile[]> {
    assertAdmin(principal);
    return this.uow.run(principal, (r) => r.profiles.listStaff());
  }

  async create(principal: Principal, input: NewRoom): Promise<RoomWithToken> {
    assertAdmin(principal);
    return this.uow.run(principal, (r) => r.rooms.create(input));
  }

  async update(principal: Principal, id: string, patch: RoomPatch): Promise<RoomWithToken> {
    assertAdmin(principal);
    const room = await this.uow.run(principal, (r) => r.rooms.update(id, patch));
    if (!room) throw Errors.notFound('Room');
    return room;
  }

  async addSchedule(principal: Principal, input: NewSchedule): Promise<Schedule> {
    assertAdmin(principal);
    return this.uow.run(principal, async (r) => {
      const room: Room | null = await r.rooms.findById(input.roomId);
      if (!room) throw Errors.notFound('Room');
      await this.assertStaff(r.profiles.findById.bind(r.profiles), input.assignedTo);
      return r.schedules.create(input);
    });
  }

  async updateSchedule(principal: Principal, id: string, patch: SchedulePatch): Promise<Schedule> {
    assertAdmin(principal);
    return this.uow.run(principal, async (r) => {
      const current = await r.schedules.findById(id);
      if (!current) throw Errors.notFound('Schedule');
      if (patch.assignedTo) await this.assertStaff(r.profiles.findById.bind(r.profiles), patch.assignedTo);
      const frequency = patch.frequency ?? current.frequency;
      const weekday = patch.weekday !== undefined ? patch.weekday : current.weekday;
      if ((frequency === 'weekly') !== (weekday !== null)) {
        throw Errors.validation('Weekly schedules need a weekday; other frequencies must not have one');
      }
      const start = patch.windowStart ?? current.windowStart;
      const end = patch.windowEnd ?? current.windowEnd;
      if (end <= start) throw Errors.validation('The window must end after it starts');
      const updated = await r.schedules.update(id, { ...patch, weekday: frequency === 'weekly' ? weekday : null });
      if (!updated) throw Errors.notFound('Schedule');
      return updated;
    });
  }

  private async assertStaff(find: (id: string) => Promise<Profile | null>, userId: string): Promise<void> {
    const person = await find(userId);
    if (!person || person.role !== 'staff') throw Errors.validation('Schedules can only be assigned to cleaning staff');
  }
}

const rank = (s: RoomStatus) => ({ overdue: 0, due: 1, upcoming: 2, done: 3, off: 4 })[s];
