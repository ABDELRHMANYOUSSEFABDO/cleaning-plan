import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { useSyncExternalStore } from 'react';
import { AppState, Platform } from 'react-native';
import { api, ApiError } from '@/core/api/client';
import type { ChecklistItem, Scan, SyncResult } from '@/core/api/types';
import { queryClient, queryKeys } from '@/core/query';

/**
 * The offline scan buffer.
 *
 * Every confirmed cleaning gets a client-generated UUID (`scanId`) the moment
 * the QR is read. That id travels with the scan through the queue, retries and
 * the batch sync, and is the primary key on the server — so a scan that is
 * sent twice (timeout, app killed mid-request, flaky Wi-Fi) is stored once.
 *
 * The queue is persisted per user, survives restarts, and drains itself when
 * the device comes back online, when the app returns to the foreground, and on
 * a short timer while anything is waiting.
 */

export interface QueuedScan {
  scanId: string;
  qr: string;
  roomId: string;
  roomName: string;
  floor: number;
  scannedAt: string;
  checklist: ChecklistItem[];
  note: string | null;
  /** Local file to upload after the scan itself is accepted. */
  photoUri: string | null;
  state: 'pending' | 'rejected';
  error?: { code: string; message: string };
  attempts: number;
}

/** Photos whose scan is already on the server but the upload hasn't succeeded yet. */
export interface PendingPhoto {
  scanId: string;
  uri: string;
  attempts: number;
}

interface State {
  userId: string | null;
  items: QueuedScan[];
  photos: PendingPhoto[];
  online: boolean;
  syncing: boolean;
  lastSyncedAt: number | null;
}

let state: State = { userId: null, items: [], photos: [], online: true, syncing: false, lastSyncedAt: null };
const listeners = new Set<() => void>();
const set = (patch: Partial<State>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};
const key = (userId: string) => `scan_queue_v1:${userId}`;

async function persist() {
  if (!state.userId) return;
  await AsyncStorage.setItem(key(state.userId), JSON.stringify({ items: state.items, photos: state.photos })).catch(() => undefined);
}

export const scanQueue = {
  getState: () => state,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },

  /** Load the signed-in user's queue (queues never mix between accounts on a shared phone). */
  async attach(userId: string | null) {
    if (userId === state.userId) return;
    if (!userId) return set({ userId: null, items: [], photos: [] });
    let saved: Pick<State, 'items' | 'photos'> = { items: [], photos: [] };
    try {
      const raw = await AsyncStorage.getItem(key(userId));
      if (raw) saved = JSON.parse(raw) as typeof saved;
    } catch {
      /* corrupted storage → start empty rather than crash */
    }
    set({ userId, items: saved.items ?? [], photos: saved.photos ?? [] });
    void syncNow();
  },

  async enqueue(scan: Omit<QueuedScan, 'state' | 'attempts'>) {
    if (state.items.some((i) => i.scanId === scan.scanId)) return;
    set({ items: [...state.items, { ...scan, state: 'pending', attempts: 0 }] });
    await persist();
    void syncNow();
  },

  async queuePhoto(scanId: string, uri: string) {
    set({ photos: [...state.photos.filter((p) => p.scanId !== scanId), { scanId, uri, attempts: 0 }] });
    await persist();
    void syncNow();
  },

  async dismiss(scanId: string) {
    set({ items: state.items.filter((i) => i.scanId !== scanId) });
    await persist();
  },
};

export const pendingCount = (s: State = state) => s.items.filter((i) => i.state === 'pending').length;

export function useScanQueue(): State {
  return useSyncExternalStore(scanQueue.subscribe, scanQueue.getState, scanQueue.getState);
}

// ------------------------------------------------------------------ sync engine

let inflight: Promise<void> | null = null;

/** Drains the queue. Safe to call any time, from anywhere — concurrent calls share one run. */
export function syncNow(): Promise<void> {
  inflight ??= drain().finally(() => {
    inflight = null;
  });
  return inflight;
}

async function drain() {
  if (!state.userId || !state.online) return;
  const batch = state.items.filter((i) => i.state === 'pending').slice(0, 50);
  if (batch.length === 0 && state.photos.length === 0) return;
  set({ syncing: true });
  try {
    if (batch.length > 0) {
      const res = await api.post<{ results: SyncResult[] }>('/scans/sync', {
        body: {
          scans: batch.map((i) => ({ scanId: i.scanId, qr: i.qr, scannedAt: i.scannedAt, checklist: i.checklist, note: i.note })),
        },
      });
      const byId = new Map(res.results.map((r) => [r.scanId, r]));
      const photos = [...state.photos];
      const items: QueuedScan[] = [];
      for (const item of state.items) {
        const r = byId.get(item.scanId);
        if (!r) items.push(item);
        else if (r.status === 'rejected') items.push({ ...item, state: 'rejected', error: r.error, attempts: item.attempts + 1 });
        else if (item.photoUri && !r.scan.photoSha256) photos.push({ scanId: item.scanId, uri: item.photoUri, attempts: 0 });
      }
      set({ items, photos });
      await persist();
    }
    for (const p of [...state.photos]) {
      try {
        await uploadPhoto(p.scanId, p.uri);
        set({ photos: state.photos.filter((x) => x.scanId !== p.scanId) });
      } catch (e) {
        // A photo the server refuses (409/400) will never succeed — drop it; keep retrying network errors.
        const permanent = e instanceof ApiError && !e.isNetwork && e.status < 500;
        set({
          photos: permanent
            ? state.photos.filter((x) => x.scanId !== p.scanId)
            : state.photos.map((x) => (x.scanId === p.scanId ? { ...x, attempts: x.attempts + 1 } : x)),
        });
      }
    }
    await persist();
    set({ lastSyncedAt: Date.now() });
    await queryClient.invalidateQueries({ queryKey: queryKeys.rooms });
    await queryClient.invalidateQueries({ queryKey: queryKeys.history });
  } catch {
    // Network or server hiccup: everything stays queued and is retried later.
  } finally {
    set({ syncing: false });
  }
}

/** Multipart upload that works for native file URIs and web blob/data URIs. */
export async function uploadPhoto(scanId: string, uri: string): Promise<Scan> {
  const form = new FormData();
  if (Platform.OS === 'web') {
    const blob = await (await fetch(uri)).blob();
    form.append('file', blob, `${scanId}.jpg`);
  } else {
    form.append('file', { uri, name: `${scanId}.jpg`, type: 'image/jpeg' } as unknown as Blob);
  }
  return api.post<Scan>(`/scans/${scanId}/photo`, { body: form });
}

// ------------------------------------------------------------------ triggers

let started = false;

/** Wire connectivity + lifecycle triggers once, at app start. */
export function startSyncEngine() {
  if (started) return () => undefined;
  started = true;
  const unsubscribeNet = NetInfo.addEventListener((s) => {
    const online = s.isConnected !== false && s.isInternetReachable !== false;
    const cameBack = online && !state.online;
    set({ online });
    if (cameBack) void syncNow();
  });
  const appState = AppState.addEventListener('change', (s) => {
    if (s === 'active') void syncNow();
  });
  // While something waits, try again every 20 s (covers "connected but no internet").
  const timer = setInterval(() => {
    if (state.items.some((i) => i.state === 'pending') || state.photos.length > 0) void syncNow();
  }, 20_000);
  return () => {
    unsubscribeNet();
    appState.remove();
    clearInterval(timer);
    started = false;
  };
}
