import type { NewSchedule, SchedulePatch, ScheduleRepository } from '../../../application/ports.js';
import type { Schedule } from '../../../domain/entities.js';
import type { Queryable } from '../client.js';
import { toSchedule, type ScheduleRow } from './mappers.js';

const COLS = 'id, room_id, assigned_to, frequency, weekday, window_start::text, window_end::text, is_active';

export class PgScheduleRepository implements ScheduleRepository {
  constructor(private readonly q: Queryable) {}

  async findById(id: string): Promise<Schedule | null> {
    const [row] = await this.q<ScheduleRow[]>`select ${this.q.unsafe(COLS)} from public.cleaning_schedules where id = ${id}`;
    return row ? toSchedule(row) : null;
  }

  async list(filter: { assignedTo?: string; roomId?: string; activeOnly?: boolean } = {}): Promise<Schedule[]> {
    const rows = await this.q<ScheduleRow[]>`
      select ${this.q.unsafe(COLS)} from public.cleaning_schedules
       where ${filter.assignedTo ? this.q`assigned_to = ${filter.assignedTo}` : this.q`true`}
         and ${filter.roomId ? this.q`room_id = ${filter.roomId}` : this.q`true`}
         and ${filter.activeOnly ? this.q`is_active` : this.q`true`}
       order by window_start, room_id`;
    return rows.map(toSchedule);
  }

  async create(input: NewSchedule): Promise<Schedule> {
    const [row] = await this.q<ScheduleRow[]>`
      insert into public.cleaning_schedules (room_id, assigned_to, frequency, weekday, window_start, window_end)
      values (${input.roomId}, ${input.assignedTo}, ${input.frequency}, ${input.weekday}, ${input.windowStart}, ${input.windowEnd})
      returning ${this.q.unsafe(COLS)}`;
    return toSchedule(row!);
  }

  async update(id: string, patch: SchedulePatch): Promise<Schedule | null> {
    const set: Record<string, unknown> = {};
    if (patch.assignedTo !== undefined) set.assigned_to = patch.assignedTo;
    if (patch.frequency !== undefined) set.frequency = patch.frequency;
    if (patch.weekday !== undefined) set.weekday = patch.weekday;
    if (patch.windowStart !== undefined) set.window_start = patch.windowStart;
    if (patch.windowEnd !== undefined) set.window_end = patch.windowEnd;
    if (patch.isActive !== undefined) set.is_active = patch.isActive;
    if (Object.keys(set).length === 0) return this.findById(id);
    const [row] = await this.q<ScheduleRow[]>`
      update public.cleaning_schedules set ${this.q(set)} where id = ${id} returning ${this.q.unsafe(COLS)}`;
    return row ? toSchedule(row) : null;
  }
}
