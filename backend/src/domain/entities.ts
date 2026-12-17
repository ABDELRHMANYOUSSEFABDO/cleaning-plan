export const ROLES = ['staff', 'admin'] as const;
export type Role = (typeof ROLES)[number];

export const FREQUENCIES = ['daily', 'weekdays', 'weekly'] as const;
export type Frequency = (typeof FREQUENCIES)[number];

export const SCAN_SOURCES = ['online', 'offline'] as const;
export type ScanSource = (typeof SCAN_SOURCES)[number];

/** The authenticated caller of a use case. */
export interface Principal {
  readonly userId: string;
  readonly role: Role;
}

export const isAdmin = (p: Pick<Principal, 'role'>): boolean => p.role === 'admin';

export interface Profile {
  id: string;
  name: string;
  email: string;
  role: Role;
  createdAt: Date;
}

export interface Room {
  id: string;
  name: string;
  floor: number;
  area: string;
  qrVersion: number;
  /** Checklist template shown after a scan. */
  checklist: string[];
  isActive: boolean;
  createdAt: Date;
}

/** "HH:MM" local wall-clock time in APP_TIMEZONE. */
export type LocalTime = string;

export interface Schedule {
  id: string;
  roomId: string;
  assignedTo: string;
  frequency: Frequency;
  /** 0 = Sunday … 6 = Saturday; only for weekly schedules. */
  weekday: number | null;
  windowStart: LocalTime;
  windowEnd: LocalTime;
  isActive: boolean;
}

export interface ChecklistItem {
  label: string;
  done: boolean;
}

export interface Scan {
  /** Client-generated UUID — the idempotency key. */
  id: string;
  roomId: string;
  userId: string;
  scheduleId: string | null;
  scannedAt: Date;
  syncedAt: Date;
  source: ScanSource;
  checklist: ChecklistItem[];
  note: string | null;
  photoPath: string | null;
  photoSha256: string | null;
}

export interface AuditEntry {
  id: number;
  scanId: string | null;
  actorId: string | null;
  action: string;
  payload: Record<string, unknown>;
  createdAt: Date;
  prevHash: string;
  hash: string;
}

export interface ChainVerification {
  valid: boolean;
  checked: number;
  brokenAtId: number | null;
  headHash: string;
}

export interface DateRange {
  from: Date;
  /** exclusive */
  to: Date;
}

export interface Page<T> {
  items: T[];
  page: number;
  pageSize: number;
  hasMore: boolean;
}

export interface PageRequest {
  page: number;
  pageSize: number;
}
