import type { SystemStore } from '../../../application/ports.js';
import type { DateRange, Schedule } from '../../../domain/entities.js';
import type { Sql } from '../client.js';
import { toSchedule, type ScheduleRow } from './mappers.js';

/**
 * Used only by background jobs. Runs as the connection owner (no end-user
 * claims), so it is deliberately limited to the few reads/writes jobs need.
 */
export class PgSystemStore implements SystemStore {
  constructor(private readonly sql: Sql) {}

  async activeSchedules(): Promise<Schedule[]> {
    const rows = await this.sql<ScheduleRow[]>`
      select s.id, s.room_id, s.assigned_to, s.frequency, s.weekday, s.window_start::text, s.window_end::text, s.is_active
        from public.cleaning_schedules s join public.rooms r on r.id = s.room_id
       where s.is_active and r.is_active`;
    return rows.map(toSchedule);
  }

  async scansBetween(range: DateRange) {
    const rows = await this.sql<{ id: string; room_id: string; user_id: string; scanned_at: Date }[]>`
      select id, room_id, user_id, scanned_at from public.scans
       where scanned_at >= ${range.from} and scanned_at < ${range.to}`;
    return rows.map((r) => ({ id: r.id, roomId: r.room_id, userId: r.user_id, scannedAt: r.scanned_at }));
  }

  async claimOverdueNotice(scheduleId: string, day: string): Promise<boolean> {
    const rows = await this.sql`
      insert into public.overdue_notifications (schedule_id, occurrence) values (${scheduleId}, ${day})
      on conflict do nothing returning 1`;
    return rows.length > 0;
  }

  async pushTargets(userIds: readonly string[]) {
    const rows = await this.sql<{ id: string; name: string; expo_push_token: string }[]>`
      select id, name, expo_push_token from public.profiles
       where id = any(${userIds as string[]}::uuid[]) and expo_push_token is not null`;
    return new Map(rows.map((r) => [r.id, { name: r.name, token: r.expo_push_token }]));
  }

  async roomNames(ids: readonly string[]) {
    const rows = await this.sql<{ id: string; name: string }[]>`
      select id, name from public.rooms where id = any(${ids as string[]}::uuid[])`;
    return new Map(rows.map((r) => [r.id, r.name]));
  }
}
