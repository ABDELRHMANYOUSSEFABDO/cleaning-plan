import type { Role } from '../../domain/entities.js';
import type { Sql } from '../db/client.js';
import type { RoleLookup } from './jwt-verifier.js';

/**
 * Fallback role lookup for tokens issued without the `user_role` claim.
 * Small TTL cache so a role change propagates within a minute.
 */
export class CachedRoleLookup implements RoleLookup {
  private readonly cache = new Map<string, { role: Role | null; expires: number }>();

  constructor(
    private readonly sql: Sql,
    private readonly ttlMs = 60_000,
    private readonly maxEntries = 5_000,
  ) {}

  async roleOf(userId: string): Promise<Role | null> {
    const now = Date.now();
    const hit = this.cache.get(userId);
    if (hit && hit.expires > now) return hit.role;

    const [row] = await this.sql<{ role: Role }[]>`select role from public.profiles where id = ${userId}`;
    const role = row?.role ?? null;
    if (this.cache.size >= this.maxEntries) this.cache.delete(this.cache.keys().next().value!);
    this.cache.set(userId, { role, expires: now + this.ttlMs });
    return role;
  }
}
