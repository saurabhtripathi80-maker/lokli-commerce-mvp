-- Replace the developer-held bootstrap token with a mailbox-verified,
-- one-time first-owner claim. The only eligible identity is admin@lokli.com.
-- Email confirmation must be enabled in Supabase Auth for this project.

create or replace function private.prepare_company_admin_bootstrap(p_email text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_completed_at timestamptz;
  v_email text := lower(btrim(coalesce(p_email, '')));
begin
  if coalesce(auth.role(), '') not in ('anon', 'authenticated') then
    raise exception 'A public signup session is required' using errcode = '42501';
  end if;

  if v_email <> 'admin@lokli.com' then
    raise exception 'Only the fixed Lokli company mailbox can be prepared' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtext('lokli-company-admin-bootstrap'));

  select completed_at into v_completed_at
  from private.company_admin_bootstrap_state
  where singleton = true
  for update;

  if v_completed_at is not null or exists (
    select 1 from private.company_admin_grants
    where staff_role = 'super_admin'
      and grant_status = 'active'
      and revoked_at is null
  ) then
    raise exception 'First Super Admin bootstrap is already completed' using errcode = '42501';
  end if;

  insert into private.company_admin_bootstrap_allowlist(email)
  values ('admin@lokli.com')
  on conflict (email) do nothing;

  if not exists (
    select 1 from private.company_admin_bootstrap_allowlist
    where email = 'admin@lokli.com' and consumed_at is null
  ) then
    raise exception 'Company mailbox bootstrap identity has already been created' using errcode = '42501';
  end if;

  return true;
end;
$function$;

revoke all on function private.prepare_company_admin_bootstrap(text) from public, anon, authenticated, service_role;
grant execute on function private.prepare_company_admin_bootstrap(text) to anon, authenticated;

create or replace function public.prepare_lokli_company_admin_bootstrap(p_email text)
returns boolean
language sql
security definer
set search_path = ''
as $function$
  select private.prepare_company_admin_bootstrap(p_email);
$function$;

revoke all on function public.prepare_lokli_company_admin_bootstrap(text) from public, service_role;
grant execute on function public.prepare_lokli_company_admin_bootstrap(text) to anon, authenticated;

-- Claiming is tied to the signed-in Auth UUID, the exact company mailbox,
-- verified email timestamp, server-written app metadata, and an unconsumed
-- one-time bootstrap latch. No caller-supplied UUID or role is accepted.
create or replace function public.claim_lokli_company_admin_bootstrap()
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_email text;
  v_confirmed_at timestamptz;
  v_app_metadata jsonb;
  v_completed_at timestamptz;
begin
  if coalesce(auth.role(), '') <> 'authenticated' or v_actor is null then
    raise exception 'A signed-in verified company identity is required' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtext('lokli-company-admin-bootstrap'));

  select lower(btrim(u.email)), u.email_confirmed_at, u.raw_app_meta_data
    into v_email, v_confirmed_at, v_app_metadata
  from auth.users u
  where u.id = v_actor
  for update;

  if v_email <> 'admin@lokli.com'
    or v_confirmed_at is null
    or coalesce(v_app_metadata ->> 'lokli_identity_type', '') <> 'company_staff'
  then
    raise exception 'Only the verified Lokli company mailbox can claim first Admin access' using errcode = '42501';
  end if;

  if not exists (
    select 1 from private.company_admin_bootstrap_allowlist
    where email = 'admin@lokli.com' and consumed_at is not null
  ) then
    raise exception 'Company Admin signup was not prepared by Lokli' using errcode = '42501';
  end if;

  select completed_at into v_completed_at
  from private.company_admin_bootstrap_state
  where singleton = true
  for update;

  if v_completed_at is not null or exists (
    select 1 from private.company_admin_grants
    where staff_role = 'super_admin'
      and grant_status = 'active'
      and revoked_at is null
  ) then
    raise exception 'First Super Admin bootstrap is already completed' using errcode = '42501';
  end if;

  insert into private.company_admin_grants (
    user_id, staff_role, permissions, grant_status, granted_by,
    grant_reason, granted_at, revoked_by, revoked_at, revoke_reason, updated_at
  ) values (
    v_actor, 'super_admin', '{}'::text[], 'active', null,
    'Initial Lokli company owner claim after verified company mailbox signup',
    now(), null, null, null, now()
  );

  insert into private.company_admin_audit_events (
    actor_user_id, target_user_id, action, reason, before_state, after_state
  ) values (
    null, v_actor, 'company_admin.bootstrap',
    'Initial Lokli company owner claim after verified company mailbox signup',
    null,
    jsonb_build_object('user_id', v_actor, 'staff_role', 'super_admin', 'grant_status', 'active')
  );

  update private.company_admin_bootstrap_state
  set completed_at = now(), completed_for = v_actor
  where singleton = true and completed_at is null;

  if not found then
    raise exception 'First Super Admin bootstrap was already consumed' using errcode = '42501';
  end if;

  return v_actor;
end;
$function$;

revoke all on function public.claim_lokli_company_admin_bootstrap() from public, anon, service_role;
grant execute on function public.claim_lokli_company_admin_bootstrap() to authenticated;

comment on function public.prepare_lokli_company_admin_bootstrap(text) is
  'Prepares only the fixed company mailbox for one-time signup; it does not grant Admin access.';
comment on function public.claim_lokli_company_admin_bootstrap() is
  'Grants the first Super Admin only to the signed-in, email-confirmed admin@lokli.com identity carrying the server-written company_staff marker.';
