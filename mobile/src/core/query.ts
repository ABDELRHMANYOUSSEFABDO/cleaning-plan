import { focusManager, onlineManager, QueryClient } from '@tanstack/react-query';
import { AppState, Platform } from 'react-native';
import { ApiError } from './api/client';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 10 * 60_000,
      retry: (count, error) => {
        // Never retry auth/validation errors; retry transient ones twice.
        if (error instanceof ApiError && error.status >= 400 && error.status < 500) return false;
        return count < 2;
      },
    },
    mutations: { retry: false },
  },
});

/** Refetch when the app returns to the foreground (React Native has no window focus). */
export function bindAppFocus() {
  const sub = AppState.addEventListener('change', (state) => {
    if (Platform.OS !== 'web') focusManager.setFocused(state === 'active');
  });
  onlineManager.setOnline(true);
  return () => sub.remove();
}

export const queryKeys = {
  me: ['me'] as const,
  rooms: ['rooms', 'my'] as const,
  history: ['scans', 'my'] as const,
};
