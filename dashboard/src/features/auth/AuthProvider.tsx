import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, queryClient, supabase } from '@/lib/core';
import type { Profile } from '@/lib/types';

type Status = 'loading' | 'signedOut' | 'signedIn';

interface AuthValue {
  status: Status;
  profile: Profile | null;
  signIn(email: string, password: string): Promise<void>;
  signOut(): Promise<void>;
  resetPassword(email: string): Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);
const ADMIN_ROLES = new Set(['admin']);
export const NOT_ADMIN_MESSAGE = 'This dashboard is for admins only. Cleaning staff use the mobile app.';

/**
 * Supabase Auth owns the session (storage + silent refresh); the API decides
 * the role. Non-admin accounts are signed out immediately.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [status, setStatus] = useState<Status>('loading');

  const loadProfile = useCallback(async () => {
    const me = await api.get<Profile>('/auth/me');
    if (!ADMIN_ROLES.has(me.role)) {
      await supabase.auth.signOut();
      throw new Error(NOT_ADMIN_MESSAGE);
    }
    setProfile(me);
    return me;
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      setSession(data.session);
      if (!data.session) return setStatus('signedOut');
      try {
        await loadProfile();
        setStatus('signedIn');
      } catch {
        setStatus('signedOut');
      }
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s);
      if (event === 'SIGNED_OUT' || !s) {
        setProfile(null);
        setStatus('signedOut');
        queryClient.clear();
      }
    });
    return () => sub.subscription.unsubscribe();
  }, [loadProfile]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw new Error(error.status === 400 ? 'Invalid email or password' : error.message);
      await loadProfile();
      setStatus('signedIn');
    },
    [loadProfile],
  );

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
  }, []);

  const resetPassword = useCallback(async (email: string) => {
    await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin });
  }, []);

  const value = useMemo(
    () => ({ status: session ? status : status === 'loading' ? 'loading' : 'signedOut', profile, signIn, signOut, resetPassword }) as AuthValue,
    [status, session, profile, signIn, signOut, resetPassword],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth outside AuthProvider');
  return ctx;
}
