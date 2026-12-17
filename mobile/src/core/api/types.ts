/** Wire types — mirror the backend's response DTOs. */

export type Role = 'staff' | 'admin';

export interface Profile {
  id: string;
  name: string;
  email: string;
  role: Role;
  createdAt: string;
}

export interface Session {
  accessToken: string;
  refreshToken: string;
  /** epoch seconds */
  expiresAt: number;
  user: Profile;
}

export type RoomStatus = 'due' | 'done' | 'overdue' | 'upcoming' | 'off';
export type OccurrenceStatus = 'upcoming' | 'due' | 'done' | 'overdue' | 'missed';

export interface Occurrence {
  scheduleId: string;
  day: string;
  start: string;
  end: string;
  status: OccurrenceStatus;
  late: boolean;
  scan: { id: string; scannedAt: string } | null;
}

export interface MyRoom {
  id: string;
  name: string;
  floor: number;
  area: string;
  checklist: string[];
  /** sha256(qr token) — matches a scanned sticker offline. */
  qrFingerprint: string;
  status: RoomStatus;
  window: { start: string; end: string } | null;
  today: Occurrence[];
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

export type SyncResult =
  | { scanId: string; status: 'created' | 'duplicate'; scan: Scan }
  | { scanId: string; status: 'rejected'; error: { code: string; message: string } };
