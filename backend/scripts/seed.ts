/**
 * Seed data — 1 admin, 4 cleaning staff, 12 rooms on 2 floors with daily,
 * weekday and weekly schedules, and one week of scans (incl. offline syncs,
 * late cleanings and missed windows). Today is shaped for a live demo:
 * past windows are done, one window is overdue, and Sara has rooms due now.
 *
 * Re-runnable: it resets rooms, schedules, scans and the audit chain.
 * Users are created through the Supabase Auth admin API
 * (SUPABASE_SERVICE_ROLE_KEY), or straight into auth.users with
 * SEED_LOCAL_AUTH=true (plain Postgres, local tests only).
 */
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import postgres from 'postgres';
import type { Frequency } from '../src/domain/entities.js';
import { occurrenceOn, type CalendarRules } from '../src/domain/schedule/occurrences.js';
import { addDays, dayKey } from '../src/domain/time/calendar.js';
import { resolveSsl, type DbSslMode } from '../src/infrastructure/db/client.js';

const env = process.env;
const DB_URL = env.DATABASE_URL;
if (!DB_URL) throw new Error('DATABASE_URL is not set');
const rules: CalendarRules = {
  timeZone: env.APP_TIMEZONE ?? 'Africa/Cairo',
  workDays: (env.WORK_DAYS ?? '0,1,2,3,4').split(',').map(Number),
  earlyGraceMinutes: Number(env.EARLY_GRACE_MINUTES ?? 15),
};

const sql = postgres(DB_URL, {
  max: 1,
  prepare: false,
  ssl: resolveSsl(DB_URL, (env.DB_SSL as DbSslMode | undefined) ?? 'auto', env.DB_SSL_CA_PATH),
  onnotice: () => undefined,
});

interface SeedUser { key: string; email: string; name: string; password: string; role: 'staff' | 'admin' }

export const SEED_USERS: SeedUser[] = [
  { key: 'admin', email: 'admin@cleanplan.test', name: 'Laila Mansour', password: 'Admin123!', role: 'admin' },
  { key: 'sara', email: 'staff@cleanplan.test', name: 'Sara Ibrahim', password: 'Staff123!', role: 'staff' },
  { key: 'omar', email: 'omar@cleanplan.test', name: 'Omar Nabil', password: 'Staff123!', role: 'staff' },
  { key: 'hana', email: 'hana@cleanplan.test', name: 'Hana Fathy', password: 'Staff123!', role: 'staff' },
  { key: 'youssef', email: 'youssef@cleanplan.test', name: 'Youssef Adel', password: 'Staff123!', role: 'staff' },
];

const RESTROOM = ['Refill soap & paper', 'Clean sinks & mirrors', 'Disinfect toilets', 'Mop floor', 'Empty bins'];
const MEETING = ['Wipe table & chairs', 'Clean whiteboard', 'Vacuum carpet', 'Empty bins'];
const KITCHEN = ['Wipe counters', 'Clean sink', 'Load dishwasher', 'Empty bins', 'Mop floor'];
const OFFICE = ['Dust desks', 'Vacuum', 'Empty bins', 'Sanitise door handles'];

interface SeedRoom { key: string; name: string; floor: number; area: string; checklist: string[] }
const ROOMS: SeedRoom[] = [
  { key: 'reception', name: 'Reception', floor: 1, area: 'Entrance', checklist: OFFICE },
  { key: 'meetA', name: 'Meeting Room A', floor: 1, area: 'East wing', checklist: MEETING },
  { key: 'meetB', name: 'Meeting Room B', floor: 1, area: 'East wing', checklist: MEETING },
  { key: 'kitchen1', name: 'Kitchen', floor: 1, area: 'West wing', checklist: KITCHEN },
  { key: 'wc1m', name: 'Restroom M', floor: 1, area: 'Core', checklist: RESTROOM },
  { key: 'wc1w', name: 'Restroom W', floor: 1, area: 'Core', checklist: RESTROOM },
  { key: 'open2', name: 'Open Office', floor: 2, area: 'North', checklist: OFFICE },
  { key: 'board', name: 'Board Room', floor: 2, area: 'South', checklist: MEETING },
  { key: 'kitchen2', name: 'Pantry', floor: 2, area: 'West wing', checklist: KITCHEN },
  { key: 'wc2m', name: 'Restroom M', floor: 2, area: 'Core', checklist: RESTROOM },
  { key: 'wc2w', name: 'Restroom W', floor: 2, area: 'Core', checklist: RESTROOM },
  { key: 'prayer', name: 'Prayer Room', floor: 2, area: 'North', checklist: ['Vacuum carpet', 'Tidy shoe rack', 'Air the room'] },
];

interface SeedSchedule { room: string; who: string; frequency: Frequency; weekday?: number; start: string; end: string }
const SCHEDULES: SeedSchedule[] = [
  { room: 'reception', who: 'sara', frequency: 'daily', start: '07:30', end: '08:30' },
  { room: 'meetA', who: 'sara', frequency: 'weekdays', start: '08:00', end: '09:00' },
  { room: 'meetB', who: 'sara', frequency: 'weekdays', start: '12:00', end: '13:30' }, // re-timed to "now" for the demo
  { room: 'kitchen1', who: 'sara', frequency: 'daily', start: '10:00', end: '11:00' },
  { room: 'kitchen1', who: 'sara', frequency: 'daily', start: '15:00', end: '16:00' },
  { room: 'wc1m', who: 'hana', frequency: 'daily', start: '09:00', end: '10:00' },
  { room: 'wc1w', who: 'hana', frequency: 'daily', start: '09:00', end: '10:00' },
  { room: 'wc1m', who: 'hana', frequency: 'daily', start: '14:00', end: '15:00' },
  { room: 'open2', who: 'omar', frequency: 'weekdays', start: '07:00', end: '08:30' },
  { room: 'board', who: 'omar', frequency: 'weekly', weekday: 4, start: '16:00', end: '18:00' }, // Thursday deep clean
  { room: 'board', who: 'sara', frequency: 'weekdays', start: '13:00', end: '14:30' },
  { room: 'kitchen2', who: 'omar', frequency: 'daily', start: '10:30', end: '11:30' },
  { room: 'wc2m', who: 'youssef', frequency: 'daily', start: '09:30', end: '10:30' },
  { room: 'wc2w', who: 'youssef', frequency: 'daily', start: '09:30', end: '10:30' },
  { room: 'prayer', who: 'youssef', frequency: 'daily', start: '11:30', end: '12:30' },
];

/** Deterministic PRNG so every run tells the same story. */
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(20261217);
const between = (min: number, max: number) => min + rand() * (max - min);
const MIN = 60_000;

async function ensureUser(u: SeedUser): Promise<string> {
  const [existing] = await sql<{ id: string }[]>`select id from auth.users where email = ${u.email}`;
  if (existing) return existing.id;
  if (env.SEED_LOCAL_AUTH === 'true') {
    const [row] = await sql<{ id: string }[]>`
      insert into auth.users (email, raw_user_meta_data) values (${u.email}, ${sql.json({ name: u.name })}) returning id`;
    return row!.id;
  }
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required to create auth users');
  }
  const admin = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  const { data, error } = await admin.auth.admin.createUser({
    email: u.email,
    password: u.password,
    email_confirm: true,
    user_metadata: { name: u.name },
  });
  if (error || !data.user) throw new Error(`Could not create ${u.email}: ${error?.message}`);
  return data.user.id;
}

const hm = (d: Date) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: rules.timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d);

async function main() {
  const users = new Map<string, string>();
  for (const u of SEED_USERS) {
    const id = await ensureUser(u);
    users.set(u.key, id);
    await sql`update public.profiles set name = ${u.name}, role = ${u.role} where id = ${id}`;
  }

  const now = new Date();
  const today = dayKey(now, rules.timeZone);

  // Demo: Meeting Room B's window opens a few minutes ago and runs ~90 min, whenever you seed.
  const demoStart = new Date(Math.floor((now.getTime() - 10 * MIN) / (5 * MIN)) * 5 * MIN);
  const demoEnd = new Date(Math.min(demoStart.getTime() + 90 * MIN, new Date(`${today}T23:59:00Z`).getTime()));
  const demo = SCHEDULES.find((s) => s.room === 'meetB')!;
  if (dayKey(demoEnd, rules.timeZone) === today && hm(demoEnd) > hm(demoStart)) {
    demo.start = hm(demoStart);
    demo.end = hm(demoEnd);
    demo.frequency = 'daily';
  }

  await sql.begin(async (tx) => {
    // The audit log is append-only by design; only the table owner can lift that, here, to reset demo data.
    await tx`alter table public.audit_log disable trigger audit_log_no_update`;
    await tx`alter table public.audit_log disable trigger audit_log_no_truncate`;
    await tx`truncate public.audit_log, public.overdue_notifications, public.scans restart identity`;
    await tx`alter table public.audit_log enable trigger audit_log_no_update`;
    await tx`alter table public.audit_log enable trigger audit_log_no_truncate`;
    await tx`delete from public.cleaning_schedules`;
    await tx`delete from public.rooms`;

    const rooms = new Map<string, { id: string; checklist: string[] }>();
    for (const r of ROOMS) {
      const [row] = await tx<{ id: string }[]>`
        insert into public.rooms (name, floor, area, checklist)
        values (${r.name}, ${r.floor}, ${r.area}, ${tx.json(r.checklist)}) returning id`;
      rooms.set(r.key, { id: row!.id, checklist: r.checklist });
    }

    const schedules = [];
    for (const s of SCHEDULES) {
      const [row] = await tx<{ id: string }[]>`
        insert into public.cleaning_schedules (room_id, assigned_to, frequency, weekday, window_start, window_end)
        values (${rooms.get(s.room)!.id}, ${users.get(s.who)!}, ${s.frequency}, ${s.weekday ?? null}, ${s.start}, ${s.end})
        returning id`;
      schedules.push({
        id: row!.id, roomId: rooms.get(s.room)!.id, assignedTo: users.get(s.who)!, frequency: s.frequency,
        weekday: s.weekday ?? null, windowStart: s.start, windowEnd: s.end, isActive: true, key: s.room,
      });
    }

    // One week of history (6 days back + today), oldest first so the audit chain reads chronologically.
    const scans: { id: string; roomId: string; userId: string; scheduleId: string; at: Date; synced: Date; source: 'online' | 'offline'; checklist: { label: string; done: boolean }[] }[] = [];
    for (let offset = -6; offset <= 0; offset++) {
      const day = addDays(today, offset);
      for (const s of schedules) {
        const o = occurrenceOn(s, day, rules);
        if (!o) continue;
        const isToday = offset === 0;
        if (isToday && o.end.getTime() > now.getTime() - 5 * MIN) continue; // still open → left for the live demo
        // The story: the Pantry was missed 3 days ago, Restroom W (floor 2) is overdue today,
        // and Reception was cleaned late yesterday.
        if (offset === -3 && s.key === 'kitchen2') continue;
        if (isToday && s.key === 'wc2w') continue;
        if (offset === -5 && s.key === 'prayer') continue;

        const late = offset === -1 && s.key === 'reception';
        const at = late
          ? new Date(o.end.getTime() + between(25, 50) * MIN)
          : new Date(o.start.getTime() + between(-8, (o.end.getTime() - o.start.getTime()) / MIN - 5) * MIN);
        if (at.getTime() > now.getTime()) continue;
        const offline = rand() < 0.18 && s.key.startsWith('wc'); // basements & restrooms: weak signal
        const synced = offline ? new Date(at.getTime() + between(12, 70) * MIN) : new Date(at.getTime() + between(1, 4) * 1000);
        const checklist = rooms.get(s.key)!.checklist.map((label) => ({ label, done: rand() > 0.07 }));
        scans.push({
          id: randomUUID(), roomId: s.roomId, userId: s.assignedTo, scheduleId: s.id, at,
          synced: synced.getTime() > now.getTime() ? now : synced, source: offline ? 'offline' : 'online', checklist,
        });
      }
    }
    scans.sort((a, b) => a.synced.getTime() - b.synced.getTime());
    for (const s of scans) {
      await tx`
        insert into public.scans (id, room_id, user_id, schedule_id, scanned_at, synced_at, source, checklist)
        values (${s.id}, ${s.roomId}, ${s.userId}, ${s.scheduleId}, ${s.at}, ${s.synced}, ${s.source}, ${tx.json(s.checklist)})`;
    }
    console.log(`✓ ${ROOMS.length} rooms on 2 floors, ${SCHEDULES.length} schedules, ${scans.length} scans (one week)`);
    console.log(`✓ demo window: Meeting Room B ${demo.start}–${demo.end} (${rules.timeZone}) for Sara`);
  });

  console.log('\nTest credentials');
  for (const u of SEED_USERS.slice(0, 2)) console.log(`  ${u.role.padEnd(5)}  ${u.email}  /  ${u.password}`);
}

try {
  await main();
} finally {
  await sql.end();
}
