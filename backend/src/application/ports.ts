import type {
  AuditEntry,
  ChainVerification,
  ChecklistItem,
  DateRange,
  Frequency,
  LocalTime,
  Page,
  PageRequest,
  Principal,
  Profile,
  Room,
  Scan,
  ScanSource,
  Schedule,
} from '../domain/entities.js';
import type { CalendarRules } from '../domain/schedule/occurrences.js';

// ----------------------------------------------------------------- repositories

export interface ProfileRepository {
  findById(id: string): Promise<Profile | null>;
  listStaff(): Promise<Profile[]>;
  setPushToken(id: string, token: string | null): Promise<void>;
}

export interface RoomWithFingerprint extends Room {
  /** sha256(qr_token) — lets the app recognise the room's QR offline without knowing the token. */
  qrFingerprint: string;
}

export interface RoomWithToken extends Room {
  qrToken: string;
}

export interface NewRoom {
  name: string;
  floor: number;
  area: string;
  checklist: string[];
}

export interface RoomPatch {
  name?: string;
  floor?: number;
  area?: string;
  checklist?: string[];
  isActive?: boolean;
  regenerateQr?: boolean;
}

export interface RoomRepository {
  findById(id: string): Promise<Room | null>;
  listAssignedTo(userId: string): Promise<RoomWithFingerprint[]>;
  listAll(): Promise<RoomWithToken[]>;
  create(input: NewRoom): Promise<RoomWithToken>;
  update(id: string, patch: RoomPatch): Promise<RoomWithToken | null>;
  /** Room id for an active room's QR token (works for staff, never reveals tokens). */
  resolveQr(token: string): Promise<string | null>;
}

export interface NewSchedule {
  roomId: string;
  assignedTo: string;
  frequency: Frequency;
  weekday: number | null;
  windowStart: LocalTime;
  windowEnd: LocalTime;
}

export type SchedulePatch = Partial<Omit<NewSchedule, 'roomId'>> & { isActive?: boolean };

export interface ScheduleRepository {
  findById(id: string): Promise<Schedule | null>;
  list(filter?: { assignedTo?: string; roomId?: string; activeOnly?: boolean }): Promise<Schedule[]>;
  create(input: NewSchedule): Promise<Schedule>;
  update(id: string, patch: SchedulePatch): Promise<Schedule | null>;
}

export interface NewScan {
  id: string;
  roomId: string;
  userId: string;
  scheduleId: string | null;
  scannedAt: Date;
  source: ScanSource;
  checklist: ChecklistItem[];
  note: string | null;
}

export interface ScanFilter {
  roomId?: string;
  userId?: string;
  range?: DateRange;
}

export interface ScanWithNames extends Scan {
  roomName: string;
  floor: number;
  userName: string;
}

export interface ScanRepository {
  /** Inserts unless the id already exists; returns the stored row either way. */
  insertIdempotent(scan: NewScan): Promise<{ scan: Scan; created: boolean }>;
  findById(id: string): Promise<ScanWithNames | null>;
  list(filter: ScanFilter, page: PageRequest): Promise<Page<ScanWithNames>>;
  listAll(filter: ScanFilter): Promise<ScanWithNames[]>;
  attachPhoto(id: string, path: string, sha256: string): Promise<Scan | null>;
}

export interface AuditFilter {
  roomId?: string;
  userId?: string;
  range?: DateRange;
}

export interface AuditEntryWithContext extends AuditEntry {
  /** When the cleaning happened (for scan events) — the audit row itself records when it was logged. */
  scannedAt: Date | null;
  actorName: string | null;
  roomId: string | null;
  roomName: string | null;
  floor: number | null;
}

export interface AuditRepository {
  list(filter: AuditFilter, page: PageRequest): Promise<Page<AuditEntryWithContext>>;
  latestHashForScans(scanIds: readonly string[]): Promise<Map<string, string>>;
  verify(): Promise<ChainVerification>;
}

export interface Repositories {
  profiles: ProfileRepository;
  rooms: RoomRepository;
  schedules: ScheduleRepository;
  scans: ScanRepository;
  audit: AuditRepository;
}

export interface UnitOfWork {
  /** Runs `work` in one transaction as `principal` — RLS applies to every query. */
  run<T>(principal: Principal, work: (repos: Repositories) => Promise<T>): Promise<T>;
}

/** Background jobs that act for the system (no end user), e.g. overdue alerts. */
export interface SystemStore {
  activeSchedules(): Promise<Schedule[]>;
  scansBetween(range: DateRange): Promise<Pick<Scan, 'id' | 'roomId' | 'userId' | 'scannedAt'>[]>;
  /** Returns true only the first time an occurrence is claimed. */
  claimOverdueNotice(scheduleId: string, day: string): Promise<boolean>;
  pushTargets(userIds: readonly string[]): Promise<Map<string, { name: string; token: string }>>;
  roomNames(ids: readonly string[]): Promise<Map<string, string>>;
}

// ----------------------------------------------------------------- services

export interface AuthSession {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  userId: string;
}

export interface AuthProvider {
  register(input: { name: string; email: string; password: string }): Promise<{ session: AuthSession | null }>;
  login(input: { email: string; password: string }): Promise<AuthSession>;
  refresh(refreshToken: string): Promise<AuthSession>;
  sendPasswordReset(email: string): Promise<void>;
}

export interface FileStorage {
  upload(bucket: string, path: string, body: Buffer, contentType: string): Promise<void>;
  signedUrl(bucket: string, path: string, expiresInSeconds: number): Promise<string | null>;
}

export interface PushMessage {
  to: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
}

export interface PushSender {
  send(messages: readonly PushMessage[]): Promise<void>;
}

export interface Clock {
  now(): Date;
}

export interface AppSettings extends CalendarRules {}
