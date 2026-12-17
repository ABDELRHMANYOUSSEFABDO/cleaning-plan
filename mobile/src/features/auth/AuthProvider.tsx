import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { api, refreshSession } from '@/core/api/client';
import type { Profile, Session } from '@/core/api/types';
import { sessionStore } from '@/core/auth/session-store';
import { queryClient } from '@/core/query';
import { cancelOverdueAlerts } from '@/features/notifications/alerts';
import { scanQueue } from '@/features/offline/queue';

type AuthStatus = 'loading' | 'signedIn' | 'signedOut';

interface AuthContextValue {
  status: AuthStatus;
  user: Profile | null;
  signIn(email: string, password: string): Promise<void>;
  register(name: string, email: string, password: string): Promise<{ requiresEmailConfirmation: boolean }>;
  forgotPassword(email: string): Promise<string>;
  signOut(): Promise<void>;
  setUser(user: Profile): void;
}

const AuthContext = createContext<AuthContextValue | null>(null);
const REFRESH_LEAD_MS = 60_000;

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [status, setStatus] = useState<AuthStatus>('loading');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Mirror the store (the API client may clear it on a rejected refresh → auto-logout).
  useEffect(() => {
    const unsubscribe = sessionStore.subscribe((s) => {
      setSession(s);
      setStatus(s ? 'signedIn' : 'signedOut');
      void scanQueue.attach(s?.user.id ?? null);
      if (!s) {
        queryClient.clear();
        cancelOverdueAlerts().catch(() => undefined);
      }
    });
    sessionStore.load().then(async (s) => {
      if (s && sessionStore.isExpired(s)) await refreshSession();
    });
    return () => {
      unsubscribe();
    };
  }, []);

  // Renew shortly before expiry; if renewal is refused the store clears → signed out.
  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    if (!session) return;
    const delay = Math.max(0, session.expiresAt * 1000 - Date.now() - REFRESH_LEAD_MS);
    timer.current = setTimeout(() => void refreshSession(), delay);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [session]);

  // Timers don't run while the app is suspended — re-check on resume.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      const s = sessionStore.get();
      if (state === 'active' && s && sessionStore.isExpired(s, 60)) void refreshSession();
    });
    return () => sub.remove();
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const s = await api.post<Session>('/auth/login', { auth: false, body: { email, password } });
    await sessionStore.set(s);
  }, []);

  const register = useCallback(async (name: string, email: string, password: string) => {
    const res = await api.post<{ requiresEmailConfirmation: boolean; session: Session | null }>('/auth/register', {
      auth: false,
      body: { name, email, password },
    });
    if (res.session) await sessionStore.set(res.session);
    return { requiresEmailConfirmation: res.requiresEmailConfirmation };
  }, []);

  const forgotPassword = useCallback(async (email: string) => {
    const res = await api.post<{ message: string }>('/auth/forgot-password', { auth: false, body: { email } });
    return res.message;
  }, []);

  const signOut = useCallback(() => sessionStore.clear(), []);
  const setUser = useCallback((user: Profile) => void sessionStore.updateUser(user), []);

  const value = useMemo<AuthContextValue>(
    () => ({ status, user: session?.user ?? null, signIn, register, forgotPassword, signOut, setUser }),
    [status, session, signIn, register, forgotPassword, signOut, setUser],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
