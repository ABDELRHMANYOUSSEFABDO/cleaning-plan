import type { AuditEntryWithContext, AuditFilter, AuditRepository } from '../../../application/ports.js';
import type { ChainVerification, Page, PageRequest } from '../../../domain/entities.js';
import type { Queryable } from '../client.js';
import { toAudit, type AuditRow } from './mappers.js';

type Row = AuditRow & { actor_name: string | null; room_id: string | null; room_name: string | null; floor: number | null; scanned_at: Date | null };

export class PgAuditRepository implements AuditRepository {
  constructor(private readonly q: Queryable) {}

  async list(f: AuditFilter, page: PageRequest): Promise<Page<AuditEntryWithContext>> {
    const rows = await this.q<Row[]>`
      select a.*, p.name as actor_name, r.id as room_id, r.name as room_name, r.floor, s.scanned_at
        from public.audit_log a
        left join public.scans s on s.id = a.scan_id
        left join public.rooms r on r.id = s.room_id
        left join public.profiles p on p.id = a.actor_id
       where ${f.roomId ? this.q`s.room_id = ${f.roomId}` : this.q`true`}
         and ${f.userId ? this.q`a.actor_id = ${f.userId}` : this.q`true`}
         and ${f.range ? this.q`coalesce(s.scanned_at, a.created_at) >= ${f.range.from} and coalesce(s.scanned_at, a.created_at) < ${f.range.to}` : this.q`true`}
       order by a.id desc
       limit ${page.pageSize + 1} offset ${(page.page - 1) * page.pageSize}`;
    return {
      items: rows.slice(0, page.pageSize).map((r) => ({
        ...toAudit(r), actorName: r.actor_name, roomId: r.room_id, roomName: r.room_name, floor: r.floor, scannedAt: r.scanned_at,
      })),
      page: page.page,
      pageSize: page.pageSize,
      hasMore: rows.length > page.pageSize,
    };
  }

  async latestHashForScans(scanIds: readonly string[]): Promise<Map<string, string>> {
    if (scanIds.length === 0) return new Map();
    const rows = await this.q<{ scan_id: string; hash: string }[]>`
      select distinct on (scan_id) scan_id, hash from public.audit_log
       where scan_id = any(${scanIds as string[]}::uuid[]) order by scan_id, id desc`;
    return new Map(rows.map((r) => [r.scan_id, r.hash]));
  }

  async verify(): Promise<ChainVerification> {
    const [row] = await this.q<{ checked: string; valid: boolean; broken_id: string | null; head_hash: string }[]>`
      select * from public.verify_audit_chain()`;
    return {
      valid: row!.valid,
      checked: Number(row!.checked),
      brokenAtId: row!.broken_id === null ? null : Number(row!.broken_id),
      headHash: row!.head_hash,
    };
  }
}
