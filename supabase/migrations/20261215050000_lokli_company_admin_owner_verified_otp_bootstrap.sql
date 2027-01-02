-- Replace the fixed-mailbox bootstrap with a one-time, verified owner identity.
-- Owner contact data is stored only in a private table and is configured separately
-- by a privileged operator. Never put owner PII or service-role credentials in source.

create table if not exists private.company_admin_bootstrap_owner (
  singleton boolean primary key default true check (singleton),
  owner_name text not null check (char_length(btrim(owner_name)) between 2 and 100),
  owner_email text not null check (
    owner_email = lower(btrim(owner_email))
    and owner_email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
  ),
  owner_phone text not null check (owner_phone ~ '^\+[1-9][0-9]{7,14}$'),
  configured_at timestamptz not null default now(),
  consumed_at timestamptz,
  consumed_by uuid references auth.users(id)
);
alter table private.company_admin_bootstrap_owner enable row level security;
revoke all on table private.company_admin_bootstrap_owner from public, anon, authenticated, service_role;

-- Configuration is a one-time server/operator action. It can be corrected only
-- before the owner has claimed access and before the bootstrap latch is consumed.
create or replace function private.configure_lokli_company_admin_owner(
  p_owner_name text,
  p_owner_email text,
  p_owner_phone text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_name text := btrim(coalesce(p_owner_name, ''));
  v_email text := lower(btrim(coalesce(p_owner_email, '')));
  v_phone text := btrim(coalesce(p_owner_phone, ''));
begin
  if coalesce(auth.role(), '') <> 'service_role' and session_user <> 'postgres' then
    raise exception 'Service role required' using errcode = '42501';
  end if;
  if char_length(v_name) not between 2 and 100
    or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    or v_phone !~ '^\+[1-9][0-9]{7,14}$'
  then
    raise exception 'Valid owner name, email and E.164 phone are required' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('lokli-company-admin-bootstrap'));
  if exists (
    select 1 from private.company_admin_bootstrap_state
    where singleton = true and completed_at is not null
  ) or exists (
    select 1 from private.company_admin_grants
    where staff_role = 'super_admin' and grant_status = 'active' and revoked_at is null
  ) then
    raise exception 'First Super Admin bootstrap is already completed' using errcode = '42501';
  end if;

  insert into private.company_admin_bootstrap_owner (
    singleton, owner_name, owner_email, owner_phone, configured_at, consumed_at, consumed_by
  ) values (true, v_name, v_email, v_phone, now(), null, null)
  on conflict (singleton) do update set
    owner_name = excluded.owner_name,
    owner_email = excluded.owner_email,
    owner_phone = excluded.owner_phone,
    configured_at = now()
  where private.company_admin_bootstrap_owner.consumed_at is null;

  if not found then
    raise exception 'Owner identity is already locked' using errcode = '42501';
  end if;
  return true;
end;
$function$;

revoke all on function private.configure_lokli_company_admin_owner(text, text, text) from public, anon, authenticated, service_role;
grant execute on function private.configure_lokli_company_admin_owner(text, text, text) to service_role;

-- A non-sensitive readiness probe prevents sending OTPs before the private
-- owner identity has been configured. It returns no contact data.
create or replace function public.lokli_company_admin_bootstrap_ready()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1 from private.company_admin_bootstrap_owner o
    where o.singleton = true and o.consumed_at is null
  )
  and not exists (
    select 1 from private.company_admin_bootstrap_state s
    where s.singleton = true and s.completed_at is not null
  )
  and not exists (
    select 1 from private.company_admin_grants g
    where g.staff_role = 'super_admin'
      and g.grant_status = 'active'
      and g.revoked_at is null
  );
$function$;
revoke all on function public.lokli_company_admin_bootstrap_ready() from public;
grant execute on function public.lokli_company_admin_bootstrap_ready() to anon, authenticated;

-- Mark only a newly created Auth identity whose email or phone matches the
-- privately configured owner. This metadata is server-written, never client-editable.
create or replace function private.mark_company_admin_identity_before_auth_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if exists (
    select 1
    from private.company_admin_bootstrap_owner o
    where o.singleton = true
      and o.consumed_at is null
      and (
        (new.email is not null and lower(btrim(new.email)) = o.owner_email)
        or (new.phone is not null and btrim(new.phone) = o.owner_phone)
      )
  ) then
    new.raw_app_meta_data :=
      coalesce(new.raw_app_meta_data, '{}'::jsonb)
      || jsonb_build_object('lokli_identity_type', 'company_staff');
  end if;
  return new;
end;
$function$;
revoke all on function private.mark_company_admin_identity_before_auth_insert() from public, anon, authenticated, service_role;

drop trigger if exists company_admin_identity_mark_before_insert on auth.users;
create trigger company_admin_identity_mark_before_insert
before insert on auth.users
for each row execute function private.mark_company_admin_identity_before_auth_insert();

-- The claim is bound to auth.uid() and a Supabase-confirmed contact. Either the
-- configured email OR the configured phone may prove ownership; arbitrary caller
-- UUIDs, role names, or contact values are never accepted.
drop function if exists public.claim_lokli_company_admin_bootstrap();
create or replace function public.claim_lokli_company_admin_bootstrap(p_full_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_user auth.users%rowtype;
  v_owner private.company_admin_bootstrap_owner%rowtype;
  v_email_verified boolean;
  v_phone_verified boolean;
  v_permissions text[] := array[
    'staff.manage',
    'audit.read',
    'kpi.read',
    'kpi.manage',
    'support.disputes.read',
    'support.disputes.manage'
  ]::text[];
begin
  if coalesce(auth.role(), '') <> 'authenticated' or v_actor is null then
    raise exception 'A verified owner session is required' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(p_full_name, ''))) not between 2 and 100 then
    raise exception 'Enter the configured owner name' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtext('lokli-company-admin-bootstrap'));

  select * into v_owner
  from private.company_admin_bootstrap_owner
  where singleton = true
  for update;
  if not found or v_owner.consumed_at is not null then
    raise exception 'Owner bootstrap is not configured or has already been used' using errcode = '42501';
  end if;

  select * into v_user
  from auth.users
  where id = v_actor
  for update;
  if not found then
    raise exception 'Authenticated owner identity was not found' using errcode = '42501';
  end if;

  v_email_verified :=
    v_user.email_confirmed_at is not null
    and lower(btrim(coalesce(v_user.email, ''))) = v_owner.owner_email;
  v_phone_verified :=
    v_user.phone_confirmed_at is not null
    and btrim(coalesce(v_user.phone, '')) = v_owner.owner_phone;

  if not (v_email_verified or v_phone_verified) then
    raise exception 'Verify the configured owner email or mobile number using its OTP' using errcode = '42501';
  end if;
  if lower(btrim(p_full_name)) <> lower(btrim(v_owner.owner_name)) then
    raise exception 'The owner name does not match the configured company owner' using errcode = '42501';
  end if;

  if exists (
    select 1 from private.company_admin_bootstrap_state
    where singleton = true and completed_at is not null
  ) or exists (
    select 1 from private.company_admin_grants
    where staff_role = 'super_admin' and grant_status = 'active' and revoked_at is null
  ) then
    raise exception 'First Super Admin bootstrap is already completed' using errcode = '42501';
  end if;

  update auth.users
  set raw_app_meta_data =
    coalesce(raw_app_meta_data, '{}'::jsonb)
    || jsonb_build_object('lokli_identity_type', 'company_staff')
  where id = v_actor;

  insert into private.company_admin_grants (
    user_id, staff_role, permissions, grant_status, granted_by,
    grant_reason, granted_at, revoked_by, revoked_at, revoke_reason, updated_at
  ) values (
    v_actor, 'super_admin', v_permissions, 'active', null,
    'Initial Lokli owner claim after verified email or mobile OTP',
    now(), null, null, null, now()
  );

  insert into private.company_admin_audit_events (
    actor_user_id, target_user_id, action, reason, before_state, after_state
  ) values (
    null, v_actor, 'company_admin.bootstrap',
    'Initial Lokli owner claim after verified email or mobile OTP',
    null,
    jsonb_build_object(
      'user_id', v_actor,
      'staff_role', 'super_admin',
      'grant_status', 'active',
      'verification_method', case when v_email_verified then 'email_otp' else 'mobile_otp' end
    )
  );

  update private.company_admin_bootstrap_state
  set completed_at = now(), completed_for = v_actor
  where singleton = true and completed_at is null;
  if not found then
    raise exception 'First Super Admin bootstrap was already consumed' using errcode = '42501';
  end if;

  update private.company_admin_bootstrap_owner
  set consumed_at = now(), consumed_by = v_actor
  where singleton = true and consumed_at is null;
  if not found then
    raise exception 'Owner bootstrap was already consumed' using errcode = '42501';
  end if;

  return v_actor;
end;
$function$;

revoke all on function public.claim_lokli_company_admin_bootstrap(text) from public, anon, service_role;
grant execute on function public.claim_lokli_company_admin_bootstrap(text) to authenticated;

-- Remove the previous fixed-email preparation path and allowlist. Existing Auth
-- users and audit history are intentionally preserved; no identity is deleted.
drop function if exists public.prepare_lokli_company_admin_bootstrap(text);
drop function if exists private.prepare_company_admin_bootstrap(text);
drop table if exists private.company_admin_bootstrap_allowlist;

comment on table private.company_admin_bootstrap_owner is
  'Private one-time company owner identity config. Contains contact PII; no client role has table access.';
comment on function public.claim_lokli_company_admin_bootstrap(text) is
  'Grants the one and only first Super Admin to the configured owner after verified email or mobile OTP.';
