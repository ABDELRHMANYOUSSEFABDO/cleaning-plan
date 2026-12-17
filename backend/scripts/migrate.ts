/**
 * Applies supabase/migrations/*.sql in order, each once, inside a transaction.
 * (Equivalent to `supabase db push` for people without the Supabase CLI.)
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import postgres from 'postgres';
import { resolveSsl, type DbSslMode } from '../src/infrastructure/db/client.js';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is not set');

const sql = postgres(url, { max: 1, onnotice: () => undefined, prepare: false,
  ssl: resolveSsl(url, (process.env.DB_SSL as DbSslMode | undefined) ?? 'auto', process.env.DB_SSL_CA_PATH) });
const dir = join(import.meta.dirname, '..', 'supabase', 'migrations');

try {
  await sql`create table if not exists public._app_migrations (name text primary key, applied_at timestamptz not null default now())`;
  await sql`revoke all on public._app_migrations from anon, authenticated`;
  const applied = new Set((await sql<{ name: string }[]>`select name from public._app_migrations`).map((r) => r.name));

  for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    if (applied.has(file)) {
      console.log(`✓ ${file} (already applied)`);
      continue;
    }
    await sql.begin(async (tx) => {
      await tx.unsafe(readFileSync(join(dir, file), 'utf8'));
      await tx`insert into public._app_migrations (name) values (${file})`;
    });
    console.log(`→ ${file} applied`);
  }
  console.log('Migrations complete.');
} finally {
  await sql.end();
}
