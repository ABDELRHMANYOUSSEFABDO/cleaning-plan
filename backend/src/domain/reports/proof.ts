import type { ChecklistItem, ScanSource } from '../entities.js';

/** One line of the proof trail: a cleaning and its place in the audit chain. */
export interface ProofRow {
  scanId: string;
  roomName: string;
  floor: number;
  staffName: string;
  scannedAt: Date;
  syncedAt: Date;
  source: ScanSource;
  late: boolean;
  checklist: ChecklistItem[];
  photoSha256: string | null;
  auditHash: string | null;
}

const csvCell = (v: string | number | boolean | null): string => {
  const s = v === null ? '' : String(v);
  // Neutralise spreadsheet formula injection, then quote when needed.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};

export function formatLocal(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
    .format(date)
    .replace(',', '');
}

export function checklistSummary(items: readonly ChecklistItem[]): string {
  if (items.length === 0) return '';
  return `${items.filter((i) => i.done).length}/${items.length}`;
}

export function proofCsv(rows: readonly ProofRow[], timeZone: string): string {
  const header = [
    'scan_id', 'room', 'floor', 'staff', 'scanned_at_local', 'scanned_at_utc', 'synced_at_utc',
    'source', 'late', 'checklist', 'photo_sha256', 'audit_hash',
  ];
  const lines = rows.map((r) =>
    [
      r.scanId, r.roomName, r.floor, r.staffName, formatLocal(r.scannedAt, timeZone), r.scannedAt.toISOString(),
      r.syncedAt.toISOString(), r.source, r.late, checklistSummary(r.checklist), r.photoSha256, r.auditHash,
    ].map(csvCell).join(','),
  );
  return [header.join(','), ...lines].join('\r\n') + '\r\n';
}
