-- The initial Company Admin identity must be marked before Auth's existing
-- AFTER INSERT profile and wallet triggers run. The allowlist is prepared only
-- by a server-side service-role endpoint after its bootstrap secret is checked.

create table if not exists private.company_admin_bootstrap_allowlist (
  email text primary key check (email = lower(btrim(email))),
  created_at timestamptz not null default now(),
  consumed_at timestamptz
);
alter table private.company_admin_bootstrap_allowlist enable row level security;
revoke all on table private.company_admin_bootstrap_allowlist from public, anon, authenticated, service_role;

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
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'Service role required' using errcode = '42501';
  end if;

  if v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    or char_length(v_email) > 254
  then
    raise exception 'A valid bootstrap email is required' using errcode = '22023';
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
  values (v_email)
  on conflict (email) do nothing;

  if not exists (
    select 1 from private.company_admin_bootstrap_allowlist
    where email = v_email and consumed_at is null
  ) then
    raise exception 'Bootstrap email has already been consumed' using errcode = '42501';
  end if;

  return true;
end;
$function$;

revoke all on function private.prepare_company_admin_bootstrap(text) from public, anon, authenticated, service_role;
grant execute on function private.prepare_company_admin_bootstrap(text) to service_role;

create or replace function private.mark_company_admin_identity_before_auth_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_allowed_email text;
begin
  -- Only the exact server-prepared company mailbox can consume the allowlist.
  -- Auth Admin invitations use this path, and a prior unconfirmed signup for
  -- that same mailbox is still safe: only its mailbox owner can verify it.
  if new.email is null then
    return new;
  end if;

  update private.company_admin_bootstrap_allowlist
  set consumed_at = now()
  where email = lower(btrim(new.email))
    and consumed_at is null
  returning email into v_allowed_email;

  if v_allowed_email is not null then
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

create or replace function public.prepare_lokli_company_admin_bootstrap(p_email text)
returns boolean
language sql
security definer
set search_path = ''
as $function$
  select private.prepare_company_admin_bootstrap(p_email);
$function$;

revoke all on function public.prepare_lokli_company_admin_bootstrap(text) from public, anon, authenticated;
grant execute on function public.prepare_lokli_company_admin_bootstrap(text) to service_role;
