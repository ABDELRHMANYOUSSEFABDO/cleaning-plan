import type { AppSettings, AuthProvider, Clock, FileStorage, PushSender } from './application/ports.js';
import { AuthService } from './application/use-cases/auth.service.js';
import { OverdueNotifier } from './application/use-cases/overdue-notifier.js';
import { ReportService } from './application/use-cases/report.service.js';
import { RoomService } from './application/use-cases/room.service.js';
import { ScanService } from './application/use-cases/scan.service.js';
import type { AppDeps } from './http/app.js';
import type { TokenVerifier } from './http/plugins/auth.js';
import type { Env } from './infrastructure/config/env.js';
import { createSql, type Sql } from './infrastructure/db/client.js';
import { PgSystemStore } from './infrastructure/db/repositories/system.store.js';
import { PgUnitOfWork } from './infrastructure/db/unit-of-work.js';
import { ExpoPushSender } from './infrastructure/push/expo-push.js';
import { PdfKitProofRenderer } from './infrastructure/reports/proof-pdf.js';
import { JwtVerifier } from './infrastructure/security/jwt-verifier.js';
import { CachedRoleLookup } from './infrastructure/security/role-lookup.js';
import { SupabaseAuthProvider } from './infrastructure/supabase/supabase-auth.provider.js';
import { DisabledStorage, SupabaseStorage } from './infrastructure/supabase/supabase-storage.js';

export interface Overrides {
  sql?: Sql;
  authProvider?: AuthProvider;
  storage?: FileStorage;
  clock?: Clock;
  verifier?: TokenVerifier;
  push?: PushSender;
}

/** Composition root — the only place that knows concrete implementations. */
export function createContainer(env: Env, overrides: Overrides = {}) {
  const sql =
    overrides.sql ??
    createSql({ url: env.DATABASE_URL, max: env.DB_POOL_MAX, prepare: env.DB_PREPARE, ssl: env.DB_SSL, sslCaPath: env.DB_SSL_CA_PATH });
  const clock: Clock = overrides.clock ?? { now: () => new Date() };
  const settings: AppSettings = {
    timeZone: env.APP_TIMEZONE,
    workDays: env.WORK_DAYS,
    earlyGraceMinutes: env.EARLY_GRACE_MINUTES,
  };

  const verifier =
    overrides.verifier ??
    new JwtVerifier({ supabaseUrl: env.SUPABASE_URL, jwtSecret: env.SUPABASE_JWT_SECRET, roleLookup: new CachedRoleLookup(sql) });
  const authProvider =
    overrides.authProvider ?? new SupabaseAuthProvider(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, env.PASSWORD_RESET_REDIRECT_URL);
  const storage =
    overrides.storage ??
    (env.SUPABASE_SERVICE_ROLE_KEY ? new SupabaseStorage(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY) : new DisabledStorage());

  const uow = new PgUnitOfWork(sql);
  const services = {
    auth: new AuthService(authProvider, uow, { principalFromToken: (t) => verifier.verify(t) }),
    rooms: new RoomService(uow, clock, settings),
    scans: new ScanService(uow, storage, clock, settings),
    reports: new ReportService(uow, clock, settings, new PdfKitProofRenderer()),
  };

  const appDeps: AppDeps = {
    services,
    settings,
    verifier,
    healthCheck: async () => {
      await sql`select 1`;
    },
    corsOrigins: env.CORS_ORIGINS,
    authRateLimit: env.AUTH_RATE_LIMIT_PER_MINUTE,
    logger:
      env.NODE_ENV === 'test'
        ? false
        : {
            level: env.LOG_LEVEL,
            redact: ['req.headers.authorization', 'req.headers.cookie'],
            ...(env.NODE_ENV === 'development' ? { transport: { target: 'pino-pretty' } } : {}),
          },
  };

  const notifier = (log: (msg: string, err?: unknown) => void) =>
    new OverdueNotifier(new PgSystemStore(sql), overrides.push ?? new ExpoPushSender(env.EXPO_ACCESS_TOKEN, log), clock, settings);

  return { sql, appDeps, notifier, close: () => sql.end({ timeout: 5 }) };
}
