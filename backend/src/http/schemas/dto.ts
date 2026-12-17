import { z } from 'zod';
import { FREQUENCIES, ROLES, SCAN_SOURCES } from '../../domain/entities.js';

export const profileDto = z.object({
  id: z.uuid(),
  name: z.string(),
  email: z.string(),
  role: z.enum(ROLES),
  createdAt: z.string(),
});

export const sessionDto = z.object({
  accessToken: z.string(),
  refreshToken: z.string(),
  expiresAt: z.number(),
  user: profileDto,
});

export const checklistItemDto = z.object({ label: z.string(), done: z.boolean() });

const occurrenceStatus = z.enum(['upcoming', 'due', 'done', 'overdue', 'missed']);

export const occurrenceDto = z.object({
  scheduleId: z.uuid(),
  day: z.string(),
  start: z.string(),
  end: z.string(),
  status: occurrenceStatus,
  late: z.boolean(),
  scan: z.object({ id: z.uuid(), scannedAt: z.string() }).nullable(),
});

export const myRoomDto = z.object({
  id: z.uuid(),
  name: z.string(),
  floor: z.number(),
  area: z.string(),
  checklist: z.array(z.string()),
  qrFingerprint: z.string(),
  status: z.enum(['due', 'done', 'overdue', 'upcoming', 'off']),
  window: z.object({ start: z.string(), end: z.string() }).nullable(),
  today: z.array(occurrenceDto),
});

export const scheduleDto = z.object({
  id: z.uuid(),
  roomId: z.uuid(),
  assignedTo: z.uuid(),
  assigneeName: z.string().optional(),
  frequency: z.enum(FREQUENCIES),
  weekday: z.number().nullable(),
  windowStart: z.string(),
  windowEnd: z.string(),
  isActive: z.boolean(),
});

export const adminRoomDto = z.object({
  id: z.uuid(),
  name: z.string(),
  floor: z.number(),
  area: z.string(),
  checklist: z.array(z.string()),
  isActive: z.boolean(),
  qrToken: z.string(),
  qrPayload: z.string(),
  qrVersion: z.number(),
  createdAt: z.string(),
  schedules: z.array(scheduleDto),
});

export const scanDto = z.object({
  id: z.uuid(),
  roomId: z.uuid(),
  roomName: z.string(),
  floor: z.number(),
  userId: z.uuid(),
  userName: z.string(),
  scheduleId: z.uuid().nullable(),
  scannedAt: z.string(),
  syncedAt: z.string(),
  source: z.enum(SCAN_SOURCES),
  checklist: z.array(checklistItemDto),
  note: z.string().nullable(),
  photoUrl: z.string().nullable(),
  photoSha256: z.string().nullable(),
});

export const syncResultDto = z.discriminatedUnion('status', [
  z.object({ scanId: z.uuid(), status: z.enum(['created', 'duplicate']), scan: scanDto }),
  z.object({ scanId: z.uuid(), status: z.literal('rejected'), error: z.object({ code: z.string(), message: z.string() }) }),
]);

export const auditDto = z.object({
  id: z.number(),
  scanId: z.uuid().nullable(),
  actorId: z.uuid().nullable(),
  actorName: z.string().nullable(),
  roomId: z.uuid().nullable(),
  roomName: z.string().nullable(),
  floor: z.number().nullable(),
  action: z.string(),
  payload: z.record(z.string(), z.unknown()),
  createdAt: z.string(),
  scannedAt: z.string().nullable(),
  prevHash: z.string(),
  hash: z.string(),
});

export const chainDto = z.object({
  valid: z.boolean(),
  checked: z.number(),
  brokenAtId: z.number().nullable(),
  headHash: z.string(),
});
