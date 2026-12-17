import type { AuditEntry, ChecklistItem, Frequency, Profile, Role, Room, Scan, ScanSource, Schedule } from '../../../domain/entities.js';

export interface ProfileRow { id: string; name: string; email: string; role: Role; created_at: Date }
export const toProfile = (r: ProfileRow): Profile => ({ id: r.id, name: r.name, email: r.email, role: r.role, createdAt: r.created_at });

export interface RoomRow {
  id: string; name: string; floor: number; area: string; qr_version: number;
  checklist: string[]; is_active: boolean; created_at: Date;
}
export const toRoom = (r: RoomRow): Room => ({
  id: r.id, name: r.name, floor: r.floor, area: r.area, qrVersion: r.qr_version,
  checklist: r.checklist, isActive: r.is_active, createdAt: r.created_at,
});

export interface ScheduleRow {
  id: string; room_id: string; assigned_to: string; frequency: Frequency; weekday: number | null;
  window_start: string; window_end: string; is_active: boolean;
}
/** Postgres `time` comes back as "HH:MM:SS"; the domain speaks "HH:MM". */
export const toSchedule = (r: ScheduleRow): Schedule => ({
  id: r.id, roomId: r.room_id, assignedTo: r.assigned_to, frequency: r.frequency, weekday: r.weekday,
  windowStart: r.window_start.slice(0, 5), windowEnd: r.window_end.slice(0, 5), isActive: r.is_active,
});

export interface ScanRow {
  id: string; room_id: string; user_id: string; schedule_id: string | null; scanned_at: Date; synced_at: Date;
  source: ScanSource; checklist: ChecklistItem[]; note: string | null; photo_path: string | null; photo_sha256: string | null;
}
export const toScan = (r: ScanRow): Scan => ({
  id: r.id, roomId: r.room_id, userId: r.user_id, scheduleId: r.schedule_id, scannedAt: r.scanned_at,
  syncedAt: r.synced_at, source: r.source, checklist: r.checklist, note: r.note, photoPath: r.photo_path,
  photoSha256: r.photo_sha256,
});

export interface AuditRow {
  id: string | number; scan_id: string | null; actor_id: string | null; action: string;
  payload: Record<string, unknown>; created_at: Date; prev_hash: string; hash: string;
}
export const toAudit = (r: AuditRow): AuditEntry => ({
  id: Number(r.id), scanId: r.scan_id, actorId: r.actor_id, action: r.action, payload: r.payload,
  createdAt: r.created_at, prevHash: r.prev_hash, hash: r.hash,
});
