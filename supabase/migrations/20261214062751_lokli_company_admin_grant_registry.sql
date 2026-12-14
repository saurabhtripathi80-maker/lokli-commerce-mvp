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

revoke all on table private.company_admin_grants from public, anon, authenticated;
grant usage on schema private to service_role;
grant select, insert, update on table private.company_admin_grants to service_role;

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
revoke all on table private.company_admin_audit_events from public, anon, authenticated;
grant insert, select on table private.company_admin_audit_events to service_role;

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
