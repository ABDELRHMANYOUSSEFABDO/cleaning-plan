import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQuery } from '@tanstack/react-query';
import { digestStringAsync, CryptoDigestAlgorithm } from 'expo-crypto';
import { useMemo } from 'react';
import { api, ApiError } from '@/core/api/client';
import type { MyRoom, RoomStatus } from '@/core/api/types';
import { queryKeys } from '@/core/query';
import { useAuth } from '@/features/auth/AuthProvider';
import { scheduleOverdueAlerts } from '@/features/notifications/alerts';
import { useScanQueue } from '@/features/offline/queue';

const cacheKey = (userId: string) => `rooms_cache_v1:${userId}`;

export interface RoomsData {
  rooms: MyRoom[];
  /** True when the list comes from this phone because the server is unreachable. */
  fromCache: boolean;
  fetchedAt: number;
}

/**
 * Today's rooms. The last good answer is kept on the phone, so the list — and
 * QR recognition — keep working with no signal at all.
 */
export function useMyRooms() {
  const { user } = useAuth();
  return useQuery({
    queryKey: queryKeys.rooms,
    enabled: !!user,
    refetchInterval: 60_000,
    queryFn: async (): Promise<RoomsData> => {
      try {
        const rooms = await api.get<MyRoom[]>('/rooms/my');
        const data = { rooms, fromCache: false, fetchedAt: Date.now() };
        await AsyncStorage.setItem(cacheKey(user!.id), JSON.stringify(data)).catch(() => undefined);
        void scheduleOverdueAlerts(rooms).catch(() => undefined);
        return data;
      } catch (e) {
        if (e instanceof ApiError && e.isNetwork) {
          const raw = await AsyncStorage.getItem(cacheKey(user!.id)).catch(() => null);
          if (raw) return { ...(JSON.parse(raw) as RoomsData), fromCache: true };
        }
        throw e;
      }
    },
  });
}

/** Rooms with queued (not yet synced) scans count as done today — optimistic, with a pending badge. */
export function useRoomsWithQueue(rooms: MyRoom[] | undefined) {
  const queue = useScanQueue();
  return useMemo(() => {
    if (!rooms) return undefined;
    const pending = new Map<string, string>();
    for (const q of queue.items) if (q.state === 'pending') pending.set(q.roomId, q.scannedAt);
    return rooms.map((r) => {
      const at = pending.get(r.id);
      if (!at || r.status === 'done' || r.status === 'off') return { ...r, pendingSync: !!at };
      return { ...r, status: 'done' as RoomStatus, pendingSync: true, pendingAt: at };
    });
  }, [rooms, queue.items]);
}

export type RoomView = NonNullable<ReturnType<typeof useRoomsWithQueue>>[number] & { pendingAt?: string };

/** Printed sticker payload → token. Mirrors the backend's parser. */
export function tokenFromQr(raw: string): string | null {
  const value = raw.trim();
  const token = value.startsWith('CPM1:') ? value.slice(5) : value;
  return /^[0-9a-f]{48}$/.test(token) ? token : null;
}

/** Find which of my rooms a scanned QR belongs to — offline, by comparing SHA-256 fingerprints. */
export async function matchRoom(rooms: readonly MyRoom[], token: string): Promise<MyRoom | null> {
  const fingerprint = await digestStringAsync(CryptoDigestAlgorithm.SHA256, token);
  return rooms.find((r) => r.qrFingerprint === fingerprint.toLowerCase()) ?? null;
}
