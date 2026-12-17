import { createHash } from 'node:crypto';
import type { ChecklistItem, Page, PageRequest, Principal, Scan, ScanSource } from '../../domain/entities.js';
import { DomainError, Errors } from '../../domain/errors.js';
import { assertPlausibleScanTime, normaliseChecklist, parseQrPayload } from '../../domain/scans/rules.js';
import { scheduleForScan } from '../../domain/schedule/occurrences.js';
import { assertAdmin } from '../guards.js';
import type { AppSettings, Clock, FileStorage, Repositories, ScanFilter, ScanWithNames, UnitOfWork } from '../ports.js';

export interface RecordScanInput {
  /** Client-generated UUID — retrying with the same id never creates a second cleaning. */
  scanId: string;
  qr: string;
  scannedAt: Date;
  source: ScanSource;
  checklist: ChecklistItem[];
  note: string | null;
}

export type SyncResult =
  | { scanId: string; status: 'created' | 'duplicate'; scan: ScanWithNames }
  | { scanId: string; status: 'rejected'; error: { code: string; message: string } };

export const PHOTO_BUCKET = 'scan-photos';
const PHOTO_URL_TTL = 10 * 60;
const PHOTO_TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

export class ScanService {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly storage: FileStorage,
    private readonly clock: Clock,
    private readonly settings: AppSettings,
  ) {}

  /** Confirms a cleaning by QR. Idempotent on `scanId`. */
  async record(principal: Principal, input: RecordScanInput): Promise<{ scan: ScanWithNames; created: boolean }> {
    return this.uow.run(principal, (r) => this.recordIn(r, principal, input));
  }

  /**
   * Batch sync of the offline queue. Each item is independent: one bad scan
   * (e.g. a QR that was regenerated meanwhile) never blocks the rest.
   */
  async sync(principal: Principal, items: readonly RecordScanInput[]): Promise<SyncResult[]> {
    const results: SyncResult[] = [];
    for (const item of items) {
      try {
        const { scan, created } = await this.record(principal, item);
        results.push({ scanId: item.scanId, status: created ? 'created' : 'duplicate', scan });
      } catch (error) {
        if (!(error instanceof DomainError) || error.kind === 'unavailable') throw error;
        results.push({ scanId: item.scanId, status: 'rejected', error: { code: error.code, message: error.message } });
      }
    }
    return results;
  }

  async attachPhoto(principal: Principal, scanId: string, file: { body: Buffer; contentType: string }) {
    const ext = PHOTO_TYPES[file.contentType];
    if (!ext) throw Errors.validation('Photo must be a JPEG, PNG or WebP image', 'INVALID_PHOTO');
    const existing = await this.uow.run(principal, (r) => r.scans.findById(scanId));
    if (!existing || existing.userId !== principal.userId) throw Errors.notFound('Scan');
    const sha256 = createHash('sha256').update(file.body).digest('hex');
    if (existing.photoSha256) {
      // Retried upload of the same photo is fine; a different photo is not.
      if (existing.photoSha256 === sha256) return this.withPhotoUrl(existing);
      throw Errors.conflict('A proof photo is already attached to this cleaning', 'PHOTO_ALREADY_ATTACHED');
    }
    const path = `${principal.userId}/${scanId}.${ext}`;
    await this.storage.upload(PHOTO_BUCKET, path, file.body, file.contentType);
    await this.uow.run(principal, (r) => r.scans.attachPhoto(scanId, path, sha256));
    const scan = await this.uow.run(principal, (r) => r.scans.findById(scanId));
    return this.withPhotoUrl(scan!);
  }

  /** One scan with a fresh photo link — admins see all, staff only their own (RLS). */
  async get(principal: Principal, scanId: string) {
    const scan = await this.uow.run(principal, (r) => r.scans.findById(scanId));
    if (!scan) throw Errors.notFound('Scan');
    return this.withPhotoUrl(scan);
  }

  async myHistory(principal: Principal, page: PageRequest): Promise<Page<ScanWithNames & { photoUrl: string | null }>> {
    const result = await this.uow.run(principal, (r) => r.scans.list({ userId: principal.userId }, page));
    return { ...result, items: await Promise.all(result.items.map((s) => this.withPhotoUrl(s))) };
  }

  async list(principal: Principal, filter: ScanFilter, page: PageRequest) {
    assertAdmin(principal);
    const result = await this.uow.run(principal, (r) => r.scans.list(filter, page));
    return { ...result, items: await Promise.all(result.items.map((s) => this.withPhotoUrl(s))) };
  }

  async withPhotoUrl<T extends Pick<Scan, 'photoPath'>>(scan: T): Promise<T & { photoUrl: string | null }> {
    const photoUrl = scan.photoPath ? await this.storage.signedUrl(PHOTO_BUCKET, scan.photoPath, PHOTO_URL_TTL) : null;
    return { ...scan, photoUrl };
  }

  private async recordIn(r: Repositories, principal: Principal, input: RecordScanInput) {
    // A retry of a scan we already stored is answered before any other check:
    // the room may have been edited since, but that cleaning already happened.
    const existing = await r.scans.findById(input.scanId);
    if (existing) {
      if (existing.userId !== principal.userId) throw Errors.conflict('Scan id already used', 'SCAN_ID_TAKEN');
      return { scan: existing, created: false };
    }

    const token = parseQrPayload(input.qr);
    assertPlausibleScanTime(input.scannedAt, this.clock.now());
    const roomId = await r.rooms.resolveQr(token);
    if (!roomId) throw Errors.validation('This QR code is not valid anymore — ask an admin for a new sticker', 'UNKNOWN_QR');
    const room = await r.rooms.findById(roomId);
    const schedules = await r.schedules.list({ assignedTo: principal.userId, roomId, activeOnly: true });
    if (!room || schedules.length === 0) {
      throw Errors.forbidden('This room is not on your cleaning plan', 'ROOM_NOT_ASSIGNED');
    }

    const { created } = await r.scans.insertIdempotent({
      id: input.scanId,
      roomId,
      userId: principal.userId,
      scheduleId: scheduleForScan(schedules, roomId, principal.userId, input.scannedAt, this.settings),
      scannedAt: input.scannedAt,
      source: input.source,
      checklist: normaliseChecklist(room.checklist, input.checklist),
      note: input.note,
    });
    const scan = await r.scans.findById(input.scanId);
    // Not visible after a no-op insert → the id belongs to someone else's scan.
    if (!scan) throw Errors.conflict('Scan id already used', 'SCAN_ID_TAKEN');
    return { scan, created };
  }
}
