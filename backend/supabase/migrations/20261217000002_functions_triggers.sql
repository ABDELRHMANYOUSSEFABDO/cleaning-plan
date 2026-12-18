-- =============================================================================
-- Functions & triggers — rules that hold even for a client that talks to the
-- database directly.
-- =============================================================================

create or replace function public.current_role_name()
returns public.app_role
language sql stable security definer set search_path = public, extensions
as $$
  select coalesce(
    nullif(auth.jwt() ->> 'user_role', '')::public.app_role,
    (select role from public.profiles where id = auth.uid())
  );
$$;

create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = public, extensions
as $$
  select coalesce(public.current_role_name() = 'admin', false);
$$;

-- New auth user → profile row (always staff; admins are promoted explicitly).
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = public, extensions
as $$
begin
  insert into public.profiles (id, name, email)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'name'), ''), split_part(new.email, '@', 1)),
    new.email
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Access-token hook: adds `user_role` to every JWT.
-- Enable in Supabase → Authentication → Hooks → Customize Access Token.
create or replace function public.custom_access_token_hook(event jsonb)
returns jsonb
language plpgsql stable
as $$
declare
  claims jsonb := event -> 'claims';
  user_role public.app_role;
begin
  select role into user_role from public.profiles where id = (event ->> 'user_id')::uuid;
  claims := jsonb_set(claims, '{user_role}', to_jsonb(coalesce(user_role, 'staff')::text));
  return jsonb_set(event, '{claims}', claims);
end;
$$;

grant usage on schema public to supabase_auth_admin;
grant execute on function public.custom_access_token_hook to supabase_auth_admin;
revoke execute on function public.custom_access_token_hook from authenticated, anon, public;
grant select on table public.profiles to supabase_auth_admin;

-- updated_at
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
create trigger rooms_touch     before update on public.rooms              for each row execute function public.touch_updated_at();
create trigger schedules_touch before update on public.cleaning_schedules for each row execute function public.touch_updated_at();

-- Regenerating a QR invalidates the old printout.
create or replace function public.rotate_qr_on_request()
returns trigger language plpgsql as $$
begin
  if new.qr_version > old.qr_version then
    new.qr_token := encode(gen_random_bytes(24), 'hex');
  elsif new.qr_token is distinct from old.qr_token then
    raise exception 'qr_token can only be regenerated, not set' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger rooms_rotate_qr before update on public.rooms for each row execute function public.rotate_qr_on_request();

-- -----------------------------------------------------------------------------
-- QR resolution for staff: token → room, without ever exposing tokens.
-- -----------------------------------------------------------------------------
create or replace function public.resolve_room_by_qr(token text)
returns uuid
language sql stable security definer set search_path = public, extensions
as $$
  select id from public.rooms where qr_token = token and is_active;
$$;
revoke execute on function public.resolve_room_by_qr from public, anon;
grant execute on function public.resolve_room_by_qr to authenticated;

create or replace function public.room_qr_token(room uuid)
returns text
language sql stable security definer set search_path = public, extensions
as $$
  select qr_token from public.rooms where id = room and public.is_admin();
$$;
revoke execute on function public.room_qr_token from public, anon;
grant execute on function public.room_qr_token to authenticated;

-- Staff see the fingerprint of the current QR of their rooms (for offline matching).
create or replace function public.room_qr_fingerprint(room uuid)
returns text
language sql stable security definer set search_path = public, extensions
as $$
  select encode(digest(qr_token, 'sha256'), 'hex') from public.rooms r
   where r.id = room
     and (public.is_admin() or exists (
       select 1 from public.cleaning_schedules s
        where s.room_id = r.id and s.assigned_to = auth.uid() and s.is_active));
$$;
revoke execute on function public.room_qr_fingerprint from public, anon;
grant execute on function public.room_qr_fingerprint to authenticated;

-- -----------------------------------------------------------------------------
-- Scans: server owns synced_at and the photo columns.
-- -----------------------------------------------------------------------------
create or replace function public.guard_scan()
returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    -- API traffic: the server clock decides when a scan arrived, and photos are
    -- only ever attached through the upload endpoint.
    if current_user = 'authenticated' then
      new.synced_at := now();
      new.photo_path := null;
      new.photo_sha256 := null;
    end if;
    return new;
  end if;
  -- UPDATE: only the photo can ever be attached, once.
  if new.id is distinct from old.id or new.room_id is distinct from old.room_id
  or new.user_id is distinct from old.user_id or new.scanned_at is distinct from old.scanned_at
  or new.synced_at is distinct from old.synced_at or new.checklist is distinct from old.checklist
  or new.note is distinct from old.note or new.source is distinct from old.source
  or new.schedule_id is distinct from old.schedule_id then
    raise exception 'A recorded cleaning cannot be changed' using errcode = '42501';
  end if;
  if old.photo_path is not null and new.photo_path is distinct from old.photo_path then
    raise exception 'The proof photo is already attached' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger scans_guard before insert or update on public.scans for each row execute function public.guard_scan();

-- -----------------------------------------------------------------------------
-- Audit hash chain
-- hash = sha256(prev_hash | id | scan_id | actor_id | action | payload | created_at µs)
-- -----------------------------------------------------------------------------
create or replace function public.audit_hash(
  p_prev text, p_id bigint, p_scan uuid, p_actor uuid, p_action text, p_payload jsonb, p_at timestamptz)
returns text language sql immutable set search_path = public, extensions as $$
  select encode(digest(concat_ws('|',
    p_prev, p_id::text, coalesce(p_scan::text, '-'), coalesce(p_actor::text, '-'), p_action,
    p_payload::text, (extract(epoch from p_at) * 1000000)::bigint::text), 'sha256'), 'hex');
$$;

create or replace function public.audit_chain()
returns trigger language plpgsql security definer set search_path = public, extensions as $$
begin
  -- Serialise writers so two rows can never claim the same predecessor.
  perform pg_advisory_xact_lock(hashtext('public.audit_log'));
  select hash into new.prev_hash from public.audit_log order by id desc limit 1;
  new.prev_hash := coalesce(new.prev_hash, repeat('0', 64));
  new.created_at := clock_timestamp();
  new.hash := public.audit_hash(new.prev_hash, new.id, new.scan_id, new.actor_id, new.action, new.payload, new.created_at);
  return new;
end;
$$;
create trigger audit_log_chain before insert on public.audit_log for each row execute function public.audit_chain();

create or replace function public.audit_log_immutable()
returns trigger language plpgsql as $$
begin
  raise exception 'audit_log is append-only' using errcode = '42501';
end;
$$;
create trigger audit_log_no_update before update or delete on public.audit_log
  for each row execute function public.audit_log_immutable();
create trigger audit_log_no_truncate before truncate on public.audit_log
  for each statement execute function public.audit_log_immutable();

-- Every cleaning and every attached photo lands in the chain automatically.
create or replace function public.audit_scan()
returns trigger language plpgsql security definer set search_path = public, extensions as $$
begin
  if tg_op = 'INSERT' then
    insert into public.audit_log (scan_id, actor_id, action, payload, prev_hash, hash)
    values (new.id, new.user_id, 'scan.created', jsonb_build_object(
      'room_id', new.room_id, 'scanned_at', new.scanned_at, 'synced_at', new.synced_at, 'source', new.source,
      'checklist', new.checklist), '', '');
  elsif new.photo_sha256 is not null and old.photo_sha256 is null then
    insert into public.audit_log (scan_id, actor_id, action, payload, prev_hash, hash)
    values (new.id, coalesce(auth.uid(), new.user_id), 'scan.photo_attached',
      jsonb_build_object('photo_sha256', new.photo_sha256), '', '');
  end if;
  return null;
end;
$$;
create trigger scans_audit after insert or update on public.scans for each row execute function public.audit_scan();

-- Verify the full chain. Returns the first broken row, if any.
create or replace function public.verify_audit_chain()
returns table (checked bigint, valid boolean, broken_id bigint, head_hash text)
language plpgsql stable security definer set search_path = public, extensions as $$
declare
  r record; prev text := repeat('0', 64); n bigint := 0;
begin
  if not public.is_admin() and current_user = 'authenticated' then
    raise exception 'Admins only' using errcode = '42501';
  end if;
  for r in select * from public.audit_log order by id loop
    n := n + 1;
    if r.prev_hash <> prev
       or r.hash <> public.audit_hash(r.prev_hash, r.id, r.scan_id, r.actor_id, r.action, r.payload, r.created_at) then
      return query select n, false, r.id, prev; return;
    end if;
    prev := r.hash;
  end loop;
  return query select n, true, null::bigint, prev;
end;
$$;
revoke execute on function public.verify_audit_chain from public, anon;
grant execute on function public.verify_audit_chain to authenticated;
