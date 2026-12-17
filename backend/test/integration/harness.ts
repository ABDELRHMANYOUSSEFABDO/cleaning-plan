import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SignJWT } from 'jose';
import postgres from 'postgres';
import type { AuthProvider, FileStorage, PushMessage } from '../../src/application/ports.js';
import { createContainer } from '../../src/container.js';
import type { Role } from '../../src/domain/entities.js';
import { Errors } from '../../src/domain/errors.js';
import { buildApp } from '../../src/http/app.js';
import { loadEnv } from '../../src/infrastructure/config/env.js';

/**
 * Integration harness: a throw-away database with the real migrations, the
 * real HTTP app and the real Postgres repositories. Only Supabase Auth's HTTP
 * API and Storage are faked.
 */
export const ADMIN_URL = process.env.TEST_DATABASE_ADMIN_URL;
const SUPABASE_URL = 'http://supabase.test';
const JWT_SECRET = 'test-secret-test-secret-test-secret';
const ROOT = join(import.meta.dirname, '..', '..');

export async function createHarness() {
  const dbName = `cp_test_${Date.now()}`;
  const admin = postgres(ADMIN_URL!, { onnotice: () => undefined, max: 1 });
  await admin.unsafe(`create database ${dbName}`);
  const dbUrl = ADMIN_URL!.replace(/\/[^/?]*(\?|$)/, `/${dbName}$1`);

  const owner = postgres(dbUrl, { onnotice: () => undefined, max: 1 });
  const files = [
    join(ROOT, 'test/sql/supabase-stub.sql'),
    ...readdirSync(join(ROOT, 'supabase/migrations'))
      .sort()
      .map((f) => join(ROOT, 'supabase/migrations', f)),
  ];
  for (const f of files) await owner.unsafe(readFileSync(f, 'utf8'));

  const env = loadEnv({
    NODE_ENV: 'test',
    DATABASE_URL: dbUrl,
    SUPABASE_URL,
    SUPABASE_ANON_KEY: 'anon-key-anon-key-anon-key',
    SUPABASE_JWT_SECRET: JWT_SECRET,
    APP_TIMEZONE: 'Africa/Cairo',
  });

  const sign = (userId: string, role?: Role, expiresInSeconds = 3600) =>
    new SignJWT({ role: 'authenticated', ...(role ? { user_role: role } : {}) })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(userId)
      .setIssuer(`${SUPABASE_URL}/auth/v1`)
      .setAudience('authenticated')
      .setIssuedAt(Math.floor(Date.now() / 1000) - 120)
      .setExpirationTime(Math.floor(Date.now() / 1000) + expiresInSeconds)
      .sign(new TextEncoder().encode(JWT_SECRET));

  const users = new Map<string, { id: string; password: string }>();
  const fakeAuth: AuthProvider = {
    async register({ email, password, name }) {
      const [u] = await owner<{ id: string }[]>`
        insert into auth.users (email, raw_user_meta_data) values (${email}, ${owner.json({ name })}) returning id`;
      users.set(email, { id: u!.id, password });
      return { session: { accessToken: await sign(u!.id), refreshToken: 'refresh-token-x', expiresAt: 9e9, userId: u!.id } };
    },
    async login({ email, password }) {
      const u = users.get(email);
      if (!u || u.password !== password) throw Errors.unauthorized('Invalid email or password', 'INVALID_CREDENTIALS');
      return { accessToken: await sign(u.id), refreshToken: 'refresh-token-x', expiresAt: 9e9, userId: u.id };
    },
    async refresh() {
      throw Errors.unauthorized('Session expired', 'SESSION_EXPIRED');
    },
    async sendPasswordReset() {},
  };

  const uploads = new Map<string, Buffer>();
  const fakeStorage: FileStorage = {
    async upload(bucket, path, body) {
      uploads.set(`${bucket}/${path}`, body);
    },
    async signedUrl(bucket, path) {
      return `https://storage.test/${bucket}/${path}?token=signed`;
    },
  };

  const pushed: PushMessage[] = [];
  const container = createContainer(env, {
    authProvider: fakeAuth,
    storage: fakeStorage,
    push: { send: async (m) => void pushed.push(...m) },
  });
  const app = await buildApp(container.appDeps);

  async function createUser(name: string, role: Role = 'staff') {
    const email = `${name.toLowerCase().replace(/\s+/g, '.')}@example.com`;
    const [u] = await owner<{ id: string }[]>`
      insert into auth.users (email, raw_user_meta_data) values (${email}, ${owner.json({ name })}) returning id`;
    await owner`update public.profiles set role = ${role} where id = ${u!.id}`;
    const token = await sign(u!.id, role);
    return { id: u!.id, email, token, auth: { authorization: `Bearer ${token}` } };
  }

  async function close() {
    await app.close();
    await container.close();
    await owner.end();
    await admin.unsafe(`drop database if exists ${dbName} with (force)`);
    await admin.end();
  }

  return { app, owner, createUser, sign, uploads, pushed, notifier: container.notifier(() => undefined), close };
}

export type Harness = Awaited<ReturnType<typeof createHarness>>;
