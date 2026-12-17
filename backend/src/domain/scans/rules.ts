import type { ChecklistItem } from '../entities.js';
import { Errors } from '../errors.js';

/** QR payload printed on each room's sticker: `CPM1:<48 hex chars>`. */
export const QR_PREFIX = 'CPM1:';
const TOKEN = /^[0-9a-f]{48}$/;

export function qrPayload(token: string): string {
  return `${QR_PREFIX}${token}`;
}

/** Accepts the printed payload (or a bare token) and returns the token. */
export function parseQrPayload(raw: string): string {
  const value = raw.trim();
  const token = value.startsWith(QR_PREFIX) ? value.slice(QR_PREFIX.length) : value;
  if (!TOKEN.test(token)) throw Errors.validation('This is not a room QR code', 'INVALID_QR');
  return token;
}

/** Device clocks drift and offline queues wait — but only so much. */
export const MAX_CLOCK_SKEW_MS = 5 * 60_000;
export const MAX_OFFLINE_AGE_MS = 7 * 24 * 60 * 60_000;

export function assertPlausibleScanTime(scannedAt: Date, now: Date): void {
  const t = scannedAt.getTime();
  if (Number.isNaN(t)) throw Errors.validation('Invalid scan time', 'INVALID_SCAN_TIME');
  if (t > now.getTime() + MAX_CLOCK_SKEW_MS) {
    throw Errors.validation('Scan time is in the future — check the device clock', 'SCAN_TIME_IN_FUTURE');
  }
  if (t < now.getTime() - MAX_OFFLINE_AGE_MS) {
    throw Errors.validation('This offline scan is older than 7 days and can no longer be synced', 'SCAN_TOO_OLD');
  }
}

/** Keep only checklist items that exist on the room's template, in template order. */
export function normaliseChecklist(template: readonly string[], submitted: readonly ChecklistItem[]): ChecklistItem[] {
  const done = new Map(submitted.map((i) => [i.label.trim(), i.done]));
  return template.map((label) => ({ label, done: done.get(label) ?? false }));
}
