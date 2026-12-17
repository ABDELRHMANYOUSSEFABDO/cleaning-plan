import type { ProfileRepository } from '../../../application/ports.js';
import type { Profile } from '../../../domain/entities.js';
import type { Queryable } from '../client.js';
import { toProfile, type ProfileRow } from './mappers.js';

export class PgProfileRepository implements ProfileRepository {
  constructor(private readonly q: Queryable) {}

  async findById(id: string): Promise<Profile | null> {
    const [row] = await this.q<ProfileRow[]>`select id, name, email, role, created_at from public.profiles where id = ${id}`;
    return row ? toProfile(row) : null;
  }

  async listStaff(): Promise<Profile[]> {
    const rows = await this.q<ProfileRow[]>`
      select id, name, email, role, created_at from public.profiles where role = 'staff' order by name`;
    return rows.map(toProfile);
  }

  async setPushToken(id: string, token: string | null): Promise<void> {
    await this.q`update public.profiles set expo_push_token = ${token} where id = ${id}`;
  }
}
