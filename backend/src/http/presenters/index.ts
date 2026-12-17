import type { AuditEntryWithContext, RoomWithToken, ScanWithNames } from '../../application/ports.js';
import type { AdminRoom, MyRoom } from '../../application/use-cases/room.service.js';
import type { Profile, Schedule } from '../../domain/entities.js';
import { qrPayload } from '../../domain/scans/rules.js';

const iso = (d: Date) => d.toISOString();

export const presentProfile = (p: Profile) => ({ id: p.id, name: p.name, email: p.email, role: p.role, createdAt: iso(p.createdAt) });

export const presentMyRoom = (r: MyRoom) => ({
  id: r.id,
  name: r.name,
  floor: r.floor,
  area: r.area,
  checklist: r.checklist,
  qrFingerprint: r.qrFingerprint,
  status: r.status,
  window: r.window ? { start: iso(r.window.start), end: iso(r.window.end) } : null,
  today: r.today.map((o) => ({
    scheduleId: o.scheduleId,
    day: o.day,
    start: iso(o.start),
    end: iso(o.end),
    status: o.status,
    late: o.late,
    scan: o.scan ? { id: o.scan.id, scannedAt: iso(o.scan.scannedAt) } : null,
  })),
});

export const presentSchedule = (s: Schedule & { assigneeName?: string }) => ({ ...s });

export const presentAdminRoom = (r: AdminRoom | RoomWithToken) => ({
  id: r.id,
  name: r.name,
  floor: r.floor,
  area: r.area,
  checklist: r.checklist,
  isActive: r.isActive,
  qrToken: r.qrToken,
  qrPayload: qrPayload(r.qrToken),
  qrVersion: r.qrVersion,
  createdAt: iso(r.createdAt),
  schedules: 'schedules' in r ? r.schedules.map(presentSchedule) : [],
});

export const presentScan = (s: ScanWithNames & { photoUrl: string | null }) => ({
  id: s.id,
  roomId: s.roomId,
  roomName: s.roomName,
  floor: s.floor,
  userId: s.userId,
  userName: s.userName,
  scheduleId: s.scheduleId,
  scannedAt: iso(s.scannedAt),
  syncedAt: iso(s.syncedAt),
  source: s.source,
  checklist: s.checklist,
  note: s.note,
  photoUrl: s.photoUrl,
  photoSha256: s.photoSha256,
});

export const presentAudit = (a: AuditEntryWithContext) => ({ ...a, createdAt: iso(a.createdAt), scannedAt: a.scannedAt ? iso(a.scannedAt) : null });
