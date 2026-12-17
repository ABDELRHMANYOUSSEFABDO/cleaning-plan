-- =============================================================================
-- Row Level Security + column privileges.
-- The API connects as role `authenticated` with the caller's JWT claims, so the
-- same policies protect API traffic and direct database access alike.
-- =============================================================================

alter table public.profiles              enable row level security;
alter table public.rooms                 enable row level security;
alter table public.cleaning_schedules    enable row level security;
alter table public.scans                 enable row level security;
alter table public.audit_log             enable row level security;
alter table public.overdue_notifications enable row level security;

revoke all on public.profiles, public.rooms, public.cleaning_schedules, public.scans,
              public.audit_log, public.overdue_notifications from anon, authenticated;

-- ---------------------------------------------------------------- profiles
grant select on public.profiles to authenticated;
grant update (name, expo_push_token) on public.profiles to authenticated;

create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()));
create policy profiles_update_self on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
-- The access-token hook runs as supabase_auth_admin and must see the role.
create policy profiles_auth_admin_read on public.profiles for select to supabase_auth_admin using (true);

-- ---------------------------------------------------------------- rooms
-- Nobody reads qr_token directly: admins get it through public.room_qr_token(),
-- staff only ever see its fingerprint.
grant select (id, name, floor, area, qr_version, checklist, is_active, created_at, updated_at) on public.rooms to authenticated;
grant insert (name, floor, area, checklist, is_active) on public.rooms to authenticated;
grant update (name, floor, area, checklist, is_active, qr_version) on public.rooms to authenticated;

create policy rooms_select on public.rooms for select to authenticated
  using ((select public.is_admin()) or exists (
    select 1 from public.cleaning_schedules s
     where s.room_id = rooms.id and s.assigned_to = (select auth.uid()) and s.is_active));
create policy rooms_admin_insert on public.rooms for insert to authenticated with check ((select public.is_admin()));
create policy rooms_admin_update on public.rooms for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- ---------------------------------------------------------------- schedules
grant select on public.cleaning_schedules to authenticated;
grant insert (room_id, assigned_to, frequency, weekday, window_start, window_end, is_active) on public.cleaning_schedules to authenticated;
grant update (assigned_to, frequency, weekday, window_start, window_end, is_active) on public.cleaning_schedules to authenticated;

create policy schedules_select on public.cleaning_schedules for select to authenticated
  using (assigned_to = (select auth.uid()) or (select public.is_admin()));
create policy schedules_admin_insert on public.cleaning_schedules for insert to authenticated with check ((select public.is_admin()));
create policy schedules_admin_update on public.cleaning_schedules for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- ---------------------------------------------------------------- scans
grant select on public.scans to authenticated;
grant insert (id, room_id, user_id, schedule_id, scanned_at, source, checklist, note) on public.scans to authenticated;
grant update (photo_path, photo_sha256) on public.scans to authenticated;

create policy scans_select on public.scans for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));
-- Staff can only record cleanings, as themselves, of rooms they are assigned to.
create policy scans_insert_own on public.scans for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.cleaning_schedules s
                 where s.room_id = scans.room_id and s.assigned_to = (select auth.uid()) and s.is_active));
create policy scans_photo_own on public.scans for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ---------------------------------------------------------------- audit_log
-- Written only by triggers (security definer); readable by admins; never updatable.
grant select on public.audit_log to authenticated;
create policy audit_admin_select on public.audit_log for select to authenticated using ((select public.is_admin()));

-- ---------------------------------------------------------------- notifications (API worker only)
grant select, insert on public.overdue_notifications to authenticated;
create policy overdue_admin on public.overdue_notifications for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- ---------------------------------------------------------------- realtime
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.scans;
  end if;
end $$;
