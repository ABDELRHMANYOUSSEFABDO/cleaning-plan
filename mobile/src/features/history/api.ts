import { useInfiniteQuery } from '@tanstack/react-query';
import { api } from '@/core/api/client';
import type { Page, Scan } from '@/core/api/types';
import { queryKeys } from '@/core/query';

export function useMyScans() {
  return useInfiniteQuery({
    queryKey: queryKeys.history,
    initialPageParam: 1,
    queryFn: ({ pageParam }) => api.get<Page<Scan>>('/scans/my', { query: { page: pageParam, pageSize: 30 } }),
    getNextPageParam: (last) => (last.hasMore ? last.page + 1 : undefined),
  });
}
