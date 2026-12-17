/** Wire types — mirror the backend's response DTOs. */

export type Role = 'staff' | 'admin';
export type Frequency = 'daily' | 'weekdays' | 'weekly';
export type RoomStatus = 'due' | 'done' | 'overdue' | 'upcoming' | 'off';

export interface Profile {
  id: string;
  name: string;
  email: string;
  role: Role;
  createdAt: string;
}

export interface Schedule {
  id: string;
  roomId: string;
  assignedTo: string;
  assigneeName?: string;
  frequency: Frequency;
  weekday: number | null;
  windowStart: string;
  windowEnd: string;
  isActive: boolean;
}

export interface Room {
  id: string;
  name: string;
  floor: number;
  area: string;
  checklist: string[];
  isActive: boolean;
  qrToken: string;
  qrPayload: string;
  qrVersion: number;
  createdAt: string;
  schedules: Schedule[];
}

export interface ChecklistItem {
  label: string;
  done: boolean;
}

export interface Scan {
  id: string;
  roomId: string;
  roomName: string;
  floor: number;
  userId: string;
  userName: string;
  scheduleId: string | null;
  scannedAt: string;
  syncedAt: string;
  source: 'online' | 'offline';
  checklist: ChecklistItem[];
  note: string | null;
  photoUrl: string | null;
  photoSha256: string | null;
}

export interface Page<T> {
  items: T[];
  page: number;
  pageSize: number;
  hasMore: boolean;
}

export interface OverdueOccurrence {
  scheduleId: string;
  roomId: string;
  roomName: string;
  floor: number;
  assignedTo: string;
  assigneeName: string;
  day: string;
  start: string;
  end: string;
}

export interface Summary {
  cleaningsToday: number;
  overdueNow: number;
  dueNow: number;
  doneToday: number;
  plannedToday: number;
  staffOnDuty: number;
  missedLast7Days: number;
  overdue: OverdueOccurrence[];
  floors: { floor: number; rooms: { id: string; name: string; status: RoomStatus; assigneeName: string | null }[] }[];
}

export interface OverdueGroup {
  scheduleId: string;
  roomId: string;
  roomName: string;
  floor: number;
  assigneeName: string;
  window: string;
  lateCount: number;
  missed: { day: string; start: string; end: string; status: 'overdue' | 'missed' }[];
}

export interface AuditEntry {
  id: number;
  scanId: string | null;
  actorId: string | null;
  actorName: string | null;
  roomId: string | null;
  roomName: string | null;
  floor: number | null;
  action: string;
  payload: Record<string, unknown>;
  createdAt: string;
  scannedAt: string | null;
  prevHash: string;
  hash: string;
}

export interface ChainVerification {
  valid: boolean;
  checked: number;
  brokenAtId: number | null;
  headHash: string;
}
