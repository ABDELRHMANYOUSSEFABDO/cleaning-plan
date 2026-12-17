import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api, keys, supabase } from '@/lib/core';
import type { Page, Scan, Summary } from '@/lib/types';

/**
 * Supabase Realtime on `scans`: every confirmed cleaning (live or synced from an
 * offline phone) refreshes the KPIs and the feed. RLS applies to Realtime too,
 * so only admins receive these events. Falls back to polling if unavailable.
 */
export function useLiveScans() {
  const qc = useQueryClient();
  const [live, setLive] = useState(false);
  const [lastId, setLastId] = useState<string | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const channel = supabase
      .channel('scan-feed')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'scans' }, (payload) => {
        setLastId((payload.new as { id?: string }).id ?? null);
        // Coalesce a burst (an offline phone syncing 20 scans) into one refetch.
        clearTimeout(timer);
        timer = setTimeout(() => {
          void qc.invalidateQueries({ queryKey: keys.summary });
          void qc.invalidateQueries({ queryKey: keys.feed });
        }, 300);
      })
      .subscribe((status) => setLive(status === 'SUBSCRIBED'));
    return () => {
      clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [qc]);
  return { live, lastId };
}

export function useSummary(live: boolean) {
  return useQuery({
    queryKey: keys.summary,
    queryFn: () => api.get<Summary>('/reports/summary'),
    refetchInterval: live ? 60_000 : 15_000,
  });
}

export function useFeed(live: boolean) {
  return useQuery({
    queryKey: keys.feed,
    queryFn: () => api.get<Page<Scan>>('/scans', { page: 1, pageSize: 12 }),
    refetchInterval: live ? false : 15_000,
  });
}
