import type { NewRoom, RoomPatch, RoomRepository, RoomWithFingerprint, RoomWithToken } from '../../../application/ports.js';
import type { Room } from '../../../domain/entities.js';
import type { Queryable } from '../client.js';
import { toRoom, type RoomRow } from './mappers.js';

const COLS = 'r.id, r.name, r.floor, r.area, r.qr_version, r.checklist, r.is_active, r.created_at';

export class PgRoomRepository implements RoomRepository {
  constructor(private readonly q: Queryable) {}

  async findById(id: string): Promise<Room | null> {
    const [row] = await this.q<RoomRow[]>`select ${this.q.unsafe(COLS)} from public.rooms r where r.id = ${id}`;
    return row ? toRoom(row) : null;
  }

  async listAssignedTo(userId: string): Promise<RoomWithFingerprint[]> {
    const rows = await this.q<(RoomRow & { qr_fingerprint: string })[]>`
      select ${this.q.unsafe(COLS)}, public.room_qr_fingerprint(r.id) as qr_fingerprint
        from public.rooms r
       where r.is_active
         and exists (select 1 from public.cleaning_schedules s
                      where s.room_id = r.id and s.assigned_to = ${userId} and s.is_active)
       order by r.floor, r.name`;
    return rows.map((r) => ({ ...toRoom(r), qrFingerprint: r.qr_fingerprint }));
  }

  async listAll(): Promise<RoomWithToken[]> {
    const rows = await this.q<(RoomRow & { qr_token: string })[]>`
      select ${this.q.unsafe(COLS)}, public.room_qr_token(r.id) as qr_token
        from public.rooms r order by r.floor, r.name`;
    return rows.map((r) => ({ ...toRoom(r), qrToken: r.qr_token }));
  }

  async create(input: NewRoom): Promise<RoomWithToken> {
    const [row] = await this.q<{ id: string }[]>`
      insert into public.rooms (name, floor, area, checklist)
      values (${input.name}, ${input.floor}, ${input.area}, ${this.q.json(input.checklist)})
      returning id`;
    return (await this.withToken(row!.id))!;
  }

  async update(id: string, patch: RoomPatch): Promise<RoomWithToken | null> {
    const set: Record<string, unknown> = {};
    if (patch.name !== undefined) set.name = patch.name;
    if (patch.floor !== undefined) set.floor = patch.floor;
    if (patch.area !== undefined) set.area = patch.area;
    if (patch.isActive !== undefined) set.is_active = patch.isActive;
    if (patch.checklist !== undefined) set.checklist = this.q.json(patch.checklist);
    if (Object.keys(set).length > 0) {
      const rows = await this.q`update public.rooms set ${this.q(set)} where id = ${id} returning id`;
      if (rows.length === 0) return null;
    }
    if (patch.regenerateQr) {
      // The trigger swaps in a fresh random token whenever the version goes up.
      const rows = await this.q`update public.rooms set qr_version = qr_version + 1 where id = ${id} returning id`;
      if (rows.length === 0) return null;
    }
    return this.withToken(id);
  }

  async resolveQr(token: string): Promise<string | null> {
    const [row] = await this.q<{ id: string | null }[]>`select public.resolve_room_by_qr(${token}) as id`;
    return row?.id ?? null;
  }

  private async withToken(id: string): Promise<RoomWithToken | null> {
    const [row] = await this.q<(RoomRow & { qr_token: string })[]>`
      select ${this.q.unsafe(COLS)}, public.room_qr_token(r.id) as qr_token from public.rooms r where r.id = ${id}`;
    return row ? { ...toRoom(row), qrToken: row.qr_token } : null;
  }
}
