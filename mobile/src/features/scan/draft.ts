import type { MyRoom } from '@/core/api/types';

/**
 * The scan being confirmed, kept in memory between the camera, the confirm and
 * the done screen. Route params would put the room's QR secret in the URL on web.
 */
export interface ScanDraft {
  scanId: string;
  qr: string;
  room: MyRoom;
  scannedAt: string;
}

export interface ScanOutcome {
  scanId: string;
  roomName: string;
  floor: number;
  scannedAt: string;
  synced: boolean;
  photo: 'none' | 'uploading' | 'uploaded' | 'queued';
}

let draft: ScanDraft | null = null;
let outcome: ScanOutcome | null = null;

export const scanDraft = {
  set: (d: ScanDraft) => {
    draft = d;
  },
  get: () => draft,
  clear: () => {
    draft = null;
  },
  setOutcome: (o: ScanOutcome) => {
    outcome = o;
  },
  outcome: () => outcome,
};
