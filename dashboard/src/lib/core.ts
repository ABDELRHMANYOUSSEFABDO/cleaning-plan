import { createClient } from '@supabase/supabase-js';
import { QueryClient } from '@tanstack/react-query';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));

const env = import.meta.env;
export const API_URL = String(env.VITE_API_URL ?? 'http://localhost:3000').replace(/\/+$/, '');

/** Production builds refuse plain-HTTP APIs (except a local one), so tokens never travel in clear text. */
const isLocal = (u: string) => /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/.test(u);
const INSECURE_API = import.meta.env.PROD && !API_URL.startsWith('https://') && !isLocal(API_URL);
const SUPABASE_URL = String(env.VITE_SUPABASE_URL ?? 'http://localhost:54321');
const SUPABASE_ANON_KEY = String(env.VITE_SUPABASE_ANON_KEY ?? 'public-anon-key');

/** Supabase is used for Auth (session + refresh) and Realtime only; data goes through the API. */
export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: 'cp-admin-auth' },
});

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

type Query = Record<string, string | number | boolean | undefined | null>;

const url = (path: string, query?: Query) => {
  const u = new URL(`${API_URL}${path}`);
  for (const [k, v] of Object.entries(query ?? {})) if (v !== undefined && v !== null && v !== '') u.searchParams.set(k, String(v));
  return u.toString();
};

async function token() {
  if (INSECURE_API) throw new ApiError(0, 'INSECURE_API_URL', 'VITE_API_URL must use https:// in production builds.');
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new ApiError(401, 'NO_SESSION', 'Please sign in');
  return data.session.access_token;
}

async function request(method: string, path: string, opts: { query?: Query; body?: unknown } = {}): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(url(path, opts.query), {
      method,
      headers: {
        Authorization: `Bearer ${await token()}`,
        ...(opts.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(0, 'NETWORK_ERROR', "Can't reach the API. Check your connection.");
  }
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { message?: string; code?: string };
    if (res.status === 401) await supabase.auth.signOut();
    throw new ApiError(res.status, err.code ?? `HTTP_${res.status}`, err.message ?? 'Unexpected server error');
  }
  return res;
}

export const api = {
  get: async <T>(path: string, query?: Query) => (await request('GET', path, { query })).json() as Promise<T>,
  post: async <T>(path: string, body?: unknown) => (await request('POST', path, { body })).json() as Promise<T>,
  patch: async <T>(path: string, body?: unknown) => (await request('PATCH', path, { body })).json() as Promise<T>,
  /** Downloads a file response (CSV / PDF export) through an object URL — the token never goes in a link. */
  async download(path: string, query: Query, fallbackName: string) {
    const res = await request('GET', path, { query });
    const name = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') ?? '')?.[1] ?? fallbackName;
    const blob = await res.blob();
    const href = URL.createObjectURL(blob);
    const a = Object.assign(document.createElement('a'), { href, download: name });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 1_000);
    return { name };
  },
};

export const errorMessage = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong');

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: true,
      retry: (n, e) => !(e instanceof ApiError && e.status >= 400 && e.status < 500) && n < 2,
    },
  },
});

export const keys = {
  me: ['me'] as const,
  summary: ['summary'] as const,
  feed: ['feed'] as const,
  rooms: ['rooms'] as const,
  staff: ['staff'] as const,
  audit: (f: object) => ['audit', f] as const,
  overdue: (f: object) => ['overdue', f] as const,
  scan: (id: string) => ['scan', id] as const,
};
