import { readFileSync } from 'node:fs';
import postgres from 'postgres';

export type Sql = postgres.Sql;
export type Tx = postgres.TransactionSql;
/** Either the pool or a transaction — repositories accept both. */
export type Queryable = Sql | Tx;

export type DbSslMode = 'auto' | 'disable' | 'require' | 'verify-full';

export interface DbOptions {
  url: string;
  max: number;
  prepare: boolean;
  ssl?: DbSslMode;
  /** CA bundle for verify-full (Supabase → Database Settings → SSL → Download certificate). */
  sslCaPath?: string;
}

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);

/**
 * TLS to Postgres. `auto` = encrypted for any non-local host, plain for a
 * local dev database. `verify-full` also checks the server certificate and
 * host name against the CA you provide (protects against MITM, not only sniffing).
 */
export function resolveSsl(url: string, mode: DbSslMode = 'auto', caPath?: string): postgres.Options<{}>['ssl'] {
  const host = new URL(url).hostname;
  if (mode === 'disable' || (mode === 'auto' && LOCAL_HOSTS.has(host))) return false;
  if (mode === 'verify-full') {
    if (!caPath) throw new Error('DB_SSL=verify-full requires DB_SSL_CA_PATH');
    return { ca: readFileSync(caPath, 'utf8'), rejectUnauthorized: true, servername: host };
  }
  return 'require';
}

export function createSql({ url, max, prepare, ssl, sslCaPath }: DbOptions): Sql {
  return postgres(url, {
    max,
    prepare,
    ssl: resolveSsl(url, ssl, sslCaPath),
    idle_timeout: 20,
    connect_timeout: 10,
    max_lifetime: 60 * 30,
    onnotice: () => undefined,
    connection: { application_name: 'cleaning-plan-api' },
  });
}
