-- Company Central Admin is an independent company identity, not a marketplace participant.
-- The server assigns raw_app_meta_data.lokli_identity_type='company_staff' only through
-- the Supabase Admin API. Client-editable user_metadata is deliberately not consulted.

create table if not exists private.company_admin_grants (
  user_id uuid primary key references auth.users(id) on delete cascade,
  staff_role text not null check (staff_role in (
    'super_admin',
    'operations_admin',
    'support_disputes_admin',
    'finance_admin',
    'catalogue_admin',
    'analytics_kpi_admin',
    'auditor'
  )),
  permissions text[] not null default '{}'::text[],
  grant_status text not null default 'active'
    check (grant_status in ('active', 'revoked')),
  granted_by uuid references auth.users(id),
  grant_reason text not null check (char_length(btrim(grant_reason)) between 5 and 1000),
  granted_at timestamptz not null default now(),
  revoked_by uuid references auth.users(id),
  revoked_at timestamptz,
  revoke_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint company_admin_grant_revocation_consistency check (
    (grant_status = 'active' and revoked_at is null and revoked_by is null)
    or (grant_status = 'revoked' and revoked_at is not null and revoked_by is not null)
  )
);

comment on table private.company_admin_grants is
  'Private company staff authorization registry. Not a participant role, profile, or organization membership.';

alter table private.company_admin_grants enable row level security;

revoke all on table private.company_admin_grants from public, anon, authenticated, service_role;
grant usage on schema private to service_role;
grant select on table private.company_admin_grants to service_role; -- mutations go through audited RPCs only

create table if not exists private.company_admin_audit_events (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid references auth.users(id),
  target_user_id uuid references auth.users(id),
  action text not null check (char_length(btrim(action)) between 2 and 120),
  reason text not null check (char_length(btrim(reason)) between 5 and 1000),
  before_state jsonb,
  after_state jsonb,
  request_id uuid,
  created_at timestamptz not null default now()
);

comment on table private.company_admin_audit_events is
  'Append-only audit trail for company staff grants, revocations, policy changes, and privileged operations.';

alter table private.company_admin_audit_events enable row level security;
revoke all on table private.company_admin_audit_events from public, anon, authenticated, service_role;
grant select on table private.company_admin_audit_events to service_role; -- inserts go through audited RPCs only

create or replace function private.reject_company_admin_audit_mutation()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  raise exception 'Company Admin audit events are append-only';
end;
$function$;

revoke all on function private.reject_company_admin_audit_mutation() from public, anon, authenticated, service_role;

drop trigger if exists company_admin_audit_events_no_mutation on private.company_admin_audit_events;
create trigger company_admin_audit_events_no_mutation
before update or delete on private.company_admin_audit_events
for each row execute function private.reject_company_admin_audit_mutation();

-- A signed-in user can inspect only their own grant. The browser cannot select the
-- private table or supply another user's UUID. The server still validates this result.
create or replace function public.get_lokli_company_admin_grant()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $function$
  select jsonb_build_object(
    'user_id', grant_row.user_id,
    'staff_role', grant_row.staff_role,
    'permissions', grant_row.permissions
  )
  from private.company_admin_grants as grant_row
  where grant_row.user_id = (select auth.uid())
    and grant_row.grant_status = 'active'
    and grant_row.revoked_at is null
  limit 1;
$function$;

revoke all on function public.get_lokli_company_admin_grant() from public, anon;
grant execute on function public.get_lokli_company_admin_grant() to authenticated;

-- Both historical profile handlers are guarded because live databases may still
-- carry the duplicate trigger until the separately tracked cleanup is applied.
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if coalesce(new.raw_app_meta_data ->> 'lokli_identity_type', '') = 'company_staff' then
    return new;
  end if;

  insert into public.profiles (id, full_name, phone)
  values (
    new.id,
    nullif(new.raw_user_meta_data ->> 'full_name', ''),
    nullif(new.phone, '')
  )
  on conflict (id) do nothing;

  return new;
end;
$function$;

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if coalesce(new.raw_app_meta_data ->> 'lokli_identity_type', '') = 'company_staff' then
    return new;
  end if;

  insert into public.profiles (id, full_name, phone, role, account_status)
  values (
    new.id,
    coalesce(
      nullif(new.raw_user_meta_data ->> 'full_name', ''),
      nullif(new.raw_user_meta_data ->> 'name', '')
    ),
    new.phone,
    'customer',
    'active'
  )
  on conflict (id) do nothing;

  return new;
end;
$function$;

create or replace function private.create_lokli_wallet_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if coalesce(new.raw_app_meta_data ->> 'lokli_identity_type', '') = 'company_staff' then
    return new;
  end if;

  insert into public.wallet_accounts(user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  return new;
end;
$function$;


-- One-time bootstrap latch: revoking the last Super Admin must never reopen
-- first-admin bootstrap. The row is writable only by the function owner.
create table if not exists private.company_admin_bootstrap_state (
  singleton boolean primary key default true check (singleton),
  completed_at timestamptz,
  completed_for uuid references auth.users(id)
);
insert into private.company_admin_bootstrap_state(singleton)
values (true) on conflict (singleton) do nothing;
alter table private.company_admin_bootstrap_state enable row level security;
revoke all on table private.company_admin_bootstrap_state from public, anon, authenticated, service_role;

-- Privileged grant changes are performed only through these audited server RPCs.
-- The service-role key must remain server-side. Direct table DML is intentionally
-- not granted to service_role, reducing the chance of unaudited mutations.
create or replace function private.grant_company_admin(
  p_target_user_id uuid,
  p_staff_role text,
  p_permissions text[],
  p_reason text,
  p_actor_user_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_before jsonb;
  v_after jsonb;
  v_target_metadata jsonb;
  v_bootstrap_completed_at timestamptz;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Service role required' using errcode = '42501';
  end if;

  if p_target_user_id is null
    or p_staff_role is null
    or p_staff_role not in (
      'super_admin', 'operations_admin', 'support_disputes_admin',
      'finance_admin', 'catalogue_admin', 'analytics_kpi_admin', 'auditor'
    )
    or p_reason is null or char_length(btrim(p_reason)) not between 5 and 1000
    or p_permissions is null
    or exists (select 1 from unnest(p_permissions) permission where permission is null or char_length(permission) > 120)
  then
    raise exception 'Invalid company Admin grant input' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtext('lokli-company-admin-bootstrap'));

  select raw_app_meta_data into v_target_metadata
  from auth.users where id = p_target_user_id;
  if not found or coalesce(v_target_metadata ->> 'lokli_identity_type', '') <> 'company_staff' then
    raise exception 'Target must be a server-marked company staff Auth identity' using errcode = '42501';
  end if;

  if p_actor_user_id is null then
    select completed_at into v_bootstrap_completed_at
    from private.company_admin_bootstrap_state
    where singleton = true
    for update;
    if p_staff_role <> 'super_admin' or v_bootstrap_completed_at is not null then
      raise exception 'First Super Admin bootstrap is not available' using errcode = '42501';
    end if;
  elsif not exists (
    select 1 from private.company_admin_grants
    where user_id = p_actor_user_id
      and staff_role = 'super_admin'
      and grant_status = 'active'
      and revoked_at is null
  ) then
    raise exception 'An active Super Admin actor is required' using errcode = '42501';
  end if;

  select to_jsonb(g) into v_before
  from private.company_admin_grants g
  where g.user_id = p_target_user_id;

  insert into private.company_admin_grants (
    user_id, staff_role, permissions, grant_status, granted_by,
    grant_reason, granted_at, revoked_by, revoked_at, revoke_reason, updated_at
  ) values (
    p_target_user_id, p_staff_role, p_permissions, 'active', p_actor_user_id,
    btrim(p_reason), now(), null, null, null, now()
  )
  on conflict (user_id) do update set
    staff_role = excluded.staff_role,
    permissions = excluded.permissions,
    grant_status = 'active',
    granted_by = excluded.granted_by,
    grant_reason = excluded.grant_reason,
    granted_at = now(),
    revoked_by = null,
    revoked_at = null,
    revoke_reason = null,
    updated_at = now();

  select to_jsonb(g) into v_after
  from private.company_admin_grants g
  where g.user_id = p_target_user_id;

  insert into private.company_admin_audit_events (
    actor_user_id, target_user_id, action, reason, before_state, after_state
  ) values (
    p_actor_user_id, p_target_user_id,
    case when p_actor_user_id is null then 'company_admin.bootstrap' when v_before is null then 'company_admin.grant' else 'company_admin.regrant' end,
    btrim(p_reason), v_before, v_after
  );

  if p_actor_user_id is null then
    update private.company_admin_bootstrap_state
    set completed_at = now(), completed_for = p_target_user_id
    where singleton = true and completed_at is null;
    if not found then
      raise exception 'First Super Admin bootstrap was already consumed' using errcode = '42501';
    end if;
  end if;

  return p_target_user_id;
end;
$function$;

create or replace function private.revoke_company_admin(
  p_target_user_id uuid,
  p_reason text,
  p_actor_user_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_before jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Service role required' using errcode = '42501';
  end if;
  if p_target_user_id is null or p_actor_user_id is null
    or p_reason is null or char_length(btrim(p_reason)) not between 5 and 1000
  then
    raise exception 'Invalid company Admin revocation input' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtext('lokli-company-admin-bootstrap'));

  if not exists (
    select 1 from private.company_admin_grants
    where user_id = p_actor_user_id
      and staff_role = 'super_admin'
      and grant_status = 'active'
      and revoked_at is null
  ) then
    raise exception 'An active Super Admin actor is required' using errcode = '42501';
  end if;

  select to_jsonb(g) into v_before
  from private.company_admin_grants g
  where g.user_id = p_target_user_id
    and g.grant_status = 'active'
    and g.revoked_at is null
  for update;

  if v_before is null then
    return false;
  end if;

  if exists (
    select 1 from private.company_admin_grants
    where user_id = p_target_user_id and staff_role = 'super_admin'
  ) and (
    select count(*) from private.company_admin_grants
    where staff_role = 'super_admin' and grant_status = 'active' and revoked_at is null
  ) <= 1 then
    raise exception 'The last active Super Admin cannot be revoked' using errcode = '42501';
  end if;

  update private.company_admin_grants
  set grant_status = 'revoked',
      revoked_by = p_actor_user_id,
      revoked_at = now(),
      revoke_reason = btrim(p_reason),
      updated_at = now()
  where user_id = p_target_user_id;

  insert into private.company_admin_audit_events (
    actor_user_id, target_user_id, action, reason, before_state, after_state
  ) values (
    p_actor_user_id, p_target_user_id, 'company_admin.revoke', btrim(p_reason),
    v_before,
    (select to_jsonb(g) from private.company_admin_grants g where g.user_id = p_target_user_id)
  );

  return true;
end;
$function$;

revoke all on function private.grant_company_admin(uuid, text, text[], text, uuid) from public, anon, authenticated, service_role;
revoke all on function private.revoke_company_admin(uuid, text, uuid) from public, anon, authenticated, service_role;
grant execute on function private.grant_company_admin(uuid, text, text[], text, uuid) to service_role;
grant execute on function private.revoke_company_admin(uuid, text, uuid) to service_role;
