import * as SecureStore from 'expo-secure-store';
import type { Profile, Session } from '../api/types';

/**
 * Single source of truth for the session, usable outside React (API client)
 * and observable from React (AuthProvider). Tokens live in the OS keychain /
 * keystore via SecureStore — stored under separate keys to stay below the
 * per-item size limits some iOS versions enforce.
 */
const KEYS = { access: 'auth.access', refresh: 'auth.refresh', expires: 'auth.expires', user: 'auth.user' } as const;
const options: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };

type Listener = (session: Session | null) => void;

let current: Session | null = null;
const listeners = new Set<Listener>();

const emit = () => listeners.forEach((l) => l(current));

/** A keychain write failure must not break the in-memory session (e.g. web preview). */
async function persist(write: () => Promise<unknown>) {
  try {
    await write();
  } catch (e) {
    if (__DEV__) console.warn('SecureStore write failed', e);
  }
}

export const sessionStore = {
  get: () => current,

  subscribe(listener: Listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },

  async load(): Promise<Session | null> {
    try {
      const [accessToken, refreshToken, expires, user] = await Promise.all([
        SecureStore.getItemAsync(KEYS.access, options),
        SecureStore.getItemAsync(KEYS.refresh, options),
        SecureStore.getItemAsync(KEYS.expires, options),
        SecureStore.getItemAsync(KEYS.user, options),
      ]);
      current =
        accessToken && refreshToken && expires && user
          ? { accessToken, refreshToken, expiresAt: Number(expires), user: JSON.parse(user) as Profile }
          : null;
    } catch {
      current = null;
    }
    emit();
    return current;
  },

  async set(session: Session) {
    current = session;
    emit();
    await persist(() =>
      Promise.all([
        SecureStore.setItemAsync(KEYS.access, session.accessToken, options),
        SecureStore.setItemAsync(KEYS.refresh, session.refreshToken, options),
        SecureStore.setItemAsync(KEYS.expires, String(session.expiresAt), options),
        SecureStore.setItemAsync(KEYS.user, JSON.stringify(session.user), options),
      ]),
    );
  },

  async updateUser(user: Profile) {
    if (!current) return;
    current = { ...current, user };
    emit();
    await persist(() => SecureStore.setItemAsync(KEYS.user, JSON.stringify(user), options));
  },

  async clear() {
    current = null;
    emit();
    await Promise.all(Object.values(KEYS).map((k) => SecureStore.deleteItemAsync(k, options).catch(() => undefined)));
  },

  isExpired: (s: Session, skewSeconds = 30) => s.expiresAt - skewSeconds <= Date.now() / 1000,
};
