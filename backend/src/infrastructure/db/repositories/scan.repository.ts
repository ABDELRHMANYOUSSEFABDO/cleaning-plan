import type { NewScan, ScanFilter, ScanRepository, ScanWithNames } from '../../../application/ports.js';
import type { Page, PageRequest, Scan } from '../../../domain/entities.js';
import type { Queryable } from '../client.js';
import { toScan, type ScanRow } from './mappers.js';

type Row = ScanRow & { room_name: string; floor: number; user_name: string };
const toNamed = (r: Row): ScanWithNames => ({ ...toScan(r), roomName: r.room_name, floor: r.floor, userName: r.user_name });

export class PgScanRepository implements ScanRepository {
  constructor(private readonly q: Queryable) {}

  async insertIdempotent(scan: NewScan): Promise<{ scan: Scan; created: boolean }> {
    const inserted = await this.q<ScanRow[]>`
      insert into public.scans (id, room_id, user_id, schedule_id, scanned_at, source, checklist, note)
      values (${scan.id}, ${scan.roomId}, ${scan.userId}, ${scan.scheduleId}, ${scan.scannedAt}, ${scan.source},
              ${this.q.json(scan.checklist as never)}, ${scan.note})
      on conflict (id) do nothing
      returning *`;
    if (inserted[0]) return { scan: toScan(inserted[0]), created: true };
    const [existing] = await this.q<ScanRow[]>`select * from public.scans where id = ${scan.id}`;
    return { scan: existing ? toScan(existing) : (null as never), created: false };
  }

  async findById(id: string): Promise<ScanWithNames | null> {
    const [row] = await this.q<Row[]>`${this.select()} where s.id = ${id}`;
    return row ? toNamed(row) : null;
  }

  async list(filter: ScanFilter, page: PageRequest): Promise<Page<ScanWithNames>> {
    const rows = await this.q<Row[]>`
      ${this.select()} where ${this.where(filter)}
      order by s.scanned_at desc, s.id
      limit ${page.pageSize + 1} offset ${(page.page - 1) * page.pageSize}`;
    return { items: rows.slice(0, page.pageSize).map(toNamed), page: page.page, pageSize: page.pageSize, hasMore: rows.length > page.pageSize };
  }

  async listAll(filter: ScanFilter): Promise<ScanWithNames[]> {
    const rows = await this.q<Row[]>`${this.select()} where ${this.where(filter)} order by s.scanned_at desc limit 5000`;
    return rows.map(toNamed);
  }

  async attachPhoto(id: string, path: string, sha256: string): Promise<Scan | null> {
    const [row] = await this.q<ScanRow[]>`
      update public.scans set photo_path = ${path}, photo_sha256 = ${sha256}
       where id = ${id} and photo_path is null returning *`;
    return row ? toScan(row) : null;
  }

  private select() {
    return this.q`
      select s.*, r.name as room_name, r.floor, p.name as user_name
        from public.scans s
        join public.rooms r on r.id = s.room_id
        join public.profiles p on p.id = s.user_id`;
  }

  private where(f: ScanFilter) {
    return this.q`
      ${f.roomId ? this.q`s.room_id = ${f.roomId}` : this.q`true`}
      and ${f.userId ? this.q`s.user_id = ${f.userId}` : this.q`true`}
      and ${f.range ? this.q`s.scanned_at >= ${f.range.from} and s.scanned_at < ${f.range.to}` : this.q`true`}`;
  }
}
