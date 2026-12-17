import { translate } from '@/i18n/I18nProvider';
import type { StringKey } from '@/i18n/strings';
import { en } from '@/i18n/strings';
import { sessionStore } from '../auth/session-store';
import type { Session } from './types';

export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3000').replace(/\/+$/, '');

/**
 * Release builds only talk HTTPS: tokens must never cross the network in
 * clear text. Development builds may use http:// for LAN servers; loopback is always allowed.
 */
const LOOPBACK = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/;
export const INSECURE_API_IN_RELEASE = !__DEV__ && !API_URL.startsWith('https://') && !LOOPBACK.test(API_URL);
const TIMEOUT_MS = 15_000;

/** Normalised error — matches the backend's `{ statusCode, error, message, code }`. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
  get isNetwork() {
    return this.status === 0;
  }
}

type Method = 'GET' | 'POST' | 'PATCH' | 'PUT';

interface RequestOptions {
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined>;
  auth?: boolean;
  signal?: AbortSignal;
}

function buildUrl(path: string, query?: RequestOptions['query']) {
  const qs = query
    ? Object.entries(query)
        .filter(([, v]) => v !== undefined && v !== '')
        .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
        .join('&')
    : '';
  return `${API_URL}${path}${qs ? `?${qs}` : ''}`;
}

async function rawRequest<T>(method: Method, path: string, opts: RequestOptions, token?: string): Promise<T> {
  if (INSECURE_API_IN_RELEASE) {
    throw new ApiError(0, 'INSECURE_API_URL', 'This build is configured with a non-HTTPS server address and will not send data over it.');
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  opts.signal?.addEventListener('abort', () => controller.abort());

  const isForm = typeof FormData !== 'undefined' && opts.body instanceof FormData;
  let res: Response;
  try {
    res = await fetch(buildUrl(path, opts.query), {
      method,
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        ...(opts.body !== undefined && !isForm ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: opts.body === undefined ? undefined : isForm ? (opts.body as FormData) : JSON.stringify(opts.body),
    });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', "Can't reach the server. Check your connection and try again.");
  } finally {
    clearTimeout(timer);
  }

  const text = await res.text();
  const data = text ? safeJson(text) : undefined;
  if (!res.ok) {
    const err = (data ?? {}) as { message?: string; code?: string };
    throw new ApiError(res.status, err.code ?? `HTTP_${res.status}`, err.message ?? 'Unexpected server error');
  }
  return data as T;
}

const safeJson = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

// ------------------------------------------------------------------ refresh

let refreshing: Promise<Session | null> | null = null;

/** Single-flight refresh: concurrent 401s share one refresh call. */
export function refreshSession(): Promise<Session | null> {
  const current = sessionStore.get();
  if (!current) return Promise.resolve(null);
  refreshing ??= rawRequest<Session>('POST', '/auth/refresh', { body: { refreshToken: current.refreshToken } })
    .then(async (s) => {
      await sessionStore.set(s);
      return s;
    })
    .catch(async (e: unknown) => {
      // Only a definitive rejection ends the session — not a flaky network.
      if (e instanceof ApiError && !e.isNetwork) await sessionStore.clear();
      return null;
    })
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

async function request<T>(method: Method, path: string, opts: RequestOptions = {}): Promise<T> {
  if (opts.auth === false) return rawRequest<T>(method, path, opts);

  let session = sessionStore.get();
  if (!session) throw new ApiError(401, 'NO_SESSION', 'Please sign in');
  if (sessionStore.isExpired(session)) {
    session = await refreshSession();
    if (!session) throw new ApiError(401, 'SESSION_EXPIRED', 'Your session has expired. Please sign in again.');
  }
  try {
    return await rawRequest<T>(method, path, opts, session.accessToken);
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) {
      const renewed = await refreshSession();
      if (renewed) return rawRequest<T>(method, path, opts, renewed.accessToken);
      await sessionStore.clear();
    }
    throw e;
  }
}

export const api = {
  get: <T>(path: string, opts?: RequestOptions) => request<T>('GET', path, opts),
  post: <T>(path: string, opts?: RequestOptions) => request<T>('POST', path, opts),
  patch: <T>(path: string, opts?: RequestOptions) => request<T>('PATCH', path, opts),
  put: <T>(path: string, opts?: RequestOptions) => request<T>('PUT', path, opts),
};

/** Known error codes are shown in the app language; anything else falls back to the server message. */
export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) {
    const key = `e${e.code}` as StringKey;
    return key in en ? translate(key) : e.message;
  }
  return e instanceof Error ? e.message : translate('somethingWrong');
}
