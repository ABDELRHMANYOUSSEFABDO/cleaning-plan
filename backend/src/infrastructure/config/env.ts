import { z } from 'zod';

const bool = z
  .enum(['true', 'false', '1', '0'])
  .transform((v) => v === 'true' || v === '1');

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().default('0.0.0.0'),
  PORT: z.coerce.number().int().positive().default(3000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),

  DATABASE_URL: z.url(),
  DB_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
  /** Set to false when connecting through Supavisor in transaction mode (port 6543). */
  DB_PREPARE: bool.default(true),
  /** auto = TLS for every non-local host; verify-full also validates the certificate. */
  DB_SSL: z.enum(['auto', 'disable', 'require', 'verify-full']).default('auto'),
  DB_SSL_CA_PATH: z.string().optional(),

  SUPABASE_URL: z.url(),
  SUPABASE_ANON_KEY: z.string().min(20),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20).optional(),
  /** Legacy HS256 secret. Leave empty to verify with the project's JWKS (asymmetric keys). */
  SUPABASE_JWT_SECRET: z.string().min(16).optional(),
  PASSWORD_RESET_REDIRECT_URL: z.url().optional(),

  CORS_ORIGINS: z
    .string()
    .default('http://localhost:5173')
    .transform((v) => v.split(',').map((s) => s.trim()).filter(Boolean)),
  AUTH_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(10),

  APP_TIMEZONE: z
    .string()
    .default('Africa/Cairo')
    .refine((tz) => {
      try {
        new Intl.DateTimeFormat('en', { timeZone: tz });
        return true;
      } catch {
        return false;
      }
    }, 'Invalid IANA time zone'),
  /** Days that count for "weekdays" schedules (0 = Sunday). Egypt: Sun–Thu. */
  WORK_DAYS: z
    .string()
    .default('0,1,2,3,4')
    .transform((v) => [...new Set(v.split(',').map((d) => Number(d.trim())))])
    .refine((days) => days.length > 0 && days.every((d) => Number.isInteger(d) && d >= 0 && d <= 6), 'Use 0–6, comma separated'),
  /** A scan this many minutes before a window opens still counts for it. */
  EARLY_GRACE_MINUTES: z.coerce.number().int().min(0).max(120).default(15),
  /** Overdue push job. Set false on all but one instance if you prefer. */
  OVERDUE_JOB: bool.default(true),
  EXPO_ACCESS_TOKEN: z.string().optional(),
});

export type Env = z.infer<typeof EnvSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const cleaned = Object.fromEntries(Object.entries(source).filter(([, v]) => v !== ''));
  const parsed = EnvSchema.superRefine((env, ctx) => {
    if (env.NODE_ENV === 'production' && env.DB_SSL === 'disable') {
      ctx.addIssue({ code: 'custom', path: ['DB_SSL'], message: 'DB_SSL=disable is not allowed in production' });
    }
    if (env.DB_SSL === 'verify-full' && !env.DB_SSL_CA_PATH) {
      ctx.addIssue({ code: 'custom', path: ['DB_SSL_CA_PATH'], message: 'required when DB_SSL=verify-full' });
    }
  }).safeParse(cleaned);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  • ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  return parsed.data;
}
