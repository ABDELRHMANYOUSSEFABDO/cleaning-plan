-- =============================================================================
-- Cleaning Plan Manager — core schema
-- Timestamps are timestamptz (UTC on disk). Schedule windows are local wall-clock
-- times, resolved in APP_TIMEZONE by the API.
-- =============================================================================

create extension if not exists pgcrypto;

create type public.app_role           as enum ('staff', 'admin');
create type public.schedule_frequency as enum ('daily', 'weekdays', 'weekly');
create type public.scan_source        as enum ('online', 'offline');

-- -----------------------------------------------------------------------------
-- profiles — 1:1 extension of auth.users
-- -----------------------------------------------------------------------------
create table public.profiles (
  id              uuid primary key references auth.users (id) on delete cascade,
  name            text not null check (char_length(name) between 1 and 120),
  email           text not null,
  role            public.app_role not null default 'staff',
  expo_push_token text check (expo_push_token is null or char_length(expo_push_token) <= 200),
  created_at      timestamptz not null default now()
);
create index profiles_role_idx on public.profiles (role);

-- -----------------------------------------------------------------------------
-- rooms — every room carries a secret QR token. Staff never read the token
-- itself; they get its SHA-256 fingerprint so the app can recognise a code offline.
-- -----------------------------------------------------------------------------
create table public.rooms (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(name) between 1 and 80),
  floor      smallint not null check (floor between -5 and 200),
  area       text not null default '' check (char_length(area) <= 80),
  qr_token   text not null unique default encode(gen_random_bytes(24), 'hex'),
  qr_version integer not null default 1,
  checklist  jsonb not null default '[]'::jsonb check (jsonb_typeof(checklist) = 'array' and jsonb_array_length(checklist) <= 20),
  is_active  boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint rooms_name_floor_unique unique (floor, name)
);
create index rooms_floor_idx on public.rooms (floor) where is_active;

-- -----------------------------------------------------------------------------
-- cleaning_schedules — when a room must be cleaned and by whom
-- -----------------------------------------------------------------------------
create table public.cleaning_schedules (
  id           uuid primary key default gen_random_uuid(),
  room_id      uuid not null references public.rooms (id) on delete cascade,
  assigned_to  uuid not null references public.profiles (id) on delete restrict,
  frequency    public.schedule_frequency not null default 'daily',
  weekday      smallint check (weekday between 0 and 6),
  window_start time not null,
  window_end   time not null,
  is_active    boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint schedules_window_order check (window_end > window_start),
  constraint schedules_weekly_has_day check ((frequency = 'weekly') = (weekday is not null))
);
create index schedules_assignee_idx on public.cleaning_schedules (assigned_to) where is_active;
create index schedules_room_idx     on public.cleaning_schedules (room_id);

-- -----------------------------------------------------------------------------
-- scans — proof of a cleaning. The primary key is the CLIENT-generated scan_id,
-- which is what makes offline retries idempotent.
-- -----------------------------------------------------------------------------
create table public.scans (
  id          uuid primary key,
  room_id     uuid not null references public.rooms (id) on delete restrict,
  user_id     uuid not null references public.profiles (id) on delete restrict,
  schedule_id uuid references public.cleaning_schedules (id) on delete set null,
  scanned_at  timestamptz not null,
  synced_at   timestamptz not null default now(),
  source      public.scan_source not null default 'online',
  checklist   jsonb not null default '[]'::jsonb check (jsonb_typeof(checklist) = 'array' and jsonb_array_length(checklist) <= 20),
  note        text check (note is null or char_length(note) <= 500),
  photo_path  text,
  photo_sha256 text check (photo_sha256 is null or photo_sha256 ~ '^[0-9a-f]{64}$'),
  created_at  timestamptz not null default now(),
  -- A device clock can be a little ahead; it can't be in the future or from long ago.
  constraint scans_not_future check (scanned_at <= synced_at + interval '5 minutes'),
  constraint scans_not_stale  check (scanned_at >= synced_at - interval '7 days')
);
create index scans_room_time_idx on public.scans (room_id, scanned_at desc);
create index scans_user_time_idx on public.scans (user_id, scanned_at desc);
create index scans_time_idx      on public.scans (scanned_at desc);

-- -----------------------------------------------------------------------------
-- audit_log — append-only, hash-chained. Every row's hash covers its content and
-- the previous row's hash, so editing or deleting any row breaks the chain.
-- -----------------------------------------------------------------------------
create table public.audit_log (
  id         bigint generated always as identity primary key,
  scan_id    uuid references public.scans (id) on delete restrict,
  actor_id   uuid references public.profiles (id) on delete restrict,
  action     text not null check (action ~ '^[a-z]+\.[a-z_]+$'),
  payload    jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default clock_timestamp(),
  prev_hash  text not null,
  hash       text not null unique
);
create index audit_log_scan_idx on public.audit_log (scan_id);
create index audit_log_time_idx on public.audit_log (created_at desc);

-- -----------------------------------------------------------------------------
-- overdue_notifications — one push per missed occurrence, never twice
-- -----------------------------------------------------------------------------
create table public.overdue_notifications (
  schedule_id uuid not null references public.cleaning_schedules (id) on delete cascade,
  occurrence  date not null,
  sent_at     timestamptz not null default now(),
  primary key (schedule_id, occurrence)
);
