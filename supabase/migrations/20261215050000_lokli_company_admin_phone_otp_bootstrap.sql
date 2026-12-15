-- Replace the retired fixed-email Company Admin bootstrap with a phone-verified
-- first-owner claim. The allowlisted phone is stored only in the private schema.
-- This migration is branch-only until separately approved for the hosted project.

drop function if exists public.prepare_lokli_company_admin_bootstrap(text);
drop function if exists public.claim_lokli_company_admin_bootstrap();
drop function if exists private.prepare_company_admin_bootstrap(text);
drop table if exists private.company_admin_bootstrap_allowlist;

create table if not exists private.company_admin_owner_bootstrap_config (
  singleton boolean primary key default true check (singleton),
  owner_phone_e164 text not null
    check (owner_phone_e164 ~ '^\\+91[6-9][0-9]{9}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table private.company_admin_owner_bootstrap_config enable row level security;
revoke all on table private.company_admin_owner_bootstrap_config from public, anon, authenticated, service_role;

insert into private.company_admin_owner_bootstrap_config(singleton, owner_phone_e164)
values (true, '+918588977365')
on conflict (singleton) do update
set owner_phone_e164 = excluded.owner_phone_e164,
    updated_at = now();

create table if not exists private.company_admin_owner_profile (
  user_id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null check (char_length(btrim(full_name)) between 2 and 120),
  contact_email text not null check (
    char_length(contact_email) between 5 and 254
    and contact_email = lower(btrim(contact_email))
    and contact_email ~ '^[^[:space:]@]+@[^[:space:]@]+\\.[^[:space:]@]+$'
  ),
  verified_phone_e164 text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table private.company_admin_owner_profile enable row level security;
revoke all on table private.company_admin_owner_profile from public, anon, authenticated, service_role;

-- Auth's BEFORE INSERT trigger marks only the configured, exact phone number
-- as company_staff, before participant profile/wallet triggers can run.
create or replace function private.mark_company_admin_identity_before_auth_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if new.phone is not null and exists (
    select 1
    from private.company_admin_owner_bootstrap_config c
    where c.singleton = true
      and c.owner_phone_e164 = new.phone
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

create or replace function public.claim_lokli_company_super_admin(
  p_full_name text,
  p_contact_email text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_phone text;
  v_phone_confirmed_at timestamptz;
  v_app_metadata jsonb;
  v_expected_phone text;
  v_completed_at timestamptz;
begin
  if v_actor is null then
    raise exception 'A verified Supabase phone session is required' using errcode = '42501';
  end if;

  if p_full_name is null or char_length(btrim(p_full_name)) not between 2 and 120
    or p_contact_email is null
    or char_length(btrim(p_contact_email)) not between 5 and 254
    or lower(btrim(p_contact_email)) !~ '^[^[:space:]@]+@[^[:space:]@]+\\.[^[:space:]@]+$'
  then
    raise exception 'Enter a valid name and contact email' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtext('lokli-company-admin-bootstrap'));

  select c.owner_phone_e164 into v_expected_phone
  from private.company_admin_owner_bootstrap_config c
  where c.singleton = true;

  select u.phone, u.phone_confirmed_at, u.raw_app_meta_data
    into v_phone, v_phone_confirmed_at, v_app_metadata
  from auth.users u
  where u.id = v_actor
  for update;

  if v_expected_phone is null
    or v_phone is distinct from v_expected_phone
    or v_phone_confirmed_at is null
    or coalesce(v_app_metadata ->> 'lokli_identity_type', '') <> 'company_staff'
  then
    raise exception 'This verified phone is not authorized for the first Lokli Super Admin' using errcode = '42501';
  end if;

  select s.completed_at into v_completed_at
  from private.company_admin_bootstrap_state s
  where s.singleton = true
  for update;

  if v_completed_at is not null or exists (
    select 1 from private.company_admin_grants g
    where g.staff_role = 'super_admin'
      and g.grant_status = 'active'
      and g.revoked_at is null
  ) then
    raise exception 'First Super Admin setup has already been completed' using errcode = '42501';
  end if;

  insert into private.company_admin_grants (
    user_id, staff_role, permissions, grant_status, granted_by,
    grant_reason, granted_at, revoked_by, revoked_at, revoke_reason, updated_at
  ) values (
    v_actor, 'super_admin', '{}'::text[], 'active', null,
    'Initial company owner claim after verified owner mobile OTP',
    now(), null, null, null, now()
  )
  on conflict (user_id) do update set
    staff_role = 'super_admin',
    permissions = '{}'::text[],
    grant_status = 'active',
    granted_by = null,
    grant_reason = excluded.grant_reason,
    granted_at = now(),
    revoked_by = null,
    revoked_at = null,
    revoke_reason = null,
    updated_at = now();

  insert into private.company_admin_owner_profile (
    user_id, full_name, contact_email, verified_phone_e164
  ) values (
    v_actor, btrim(p_full_name), lower(btrim(p_contact_email)), v_phone
  )
  on conflict (user_id) do update set
    full_name = excluded.full_name,
    contact_email = excluded.contact_email,
    verified_phone_e164 = excluded.verified_phone_e164,
    updated_at = now();

  insert into private.company_admin_audit_events (
    actor_user_id, target_user_id, action, reason, before_state, after_state
  ) values (
    null, v_actor, 'company_admin.bootstrap',
    'Initial company owner claim after verified owner mobile OTP',
    null,
    jsonb_build_object(
      'user_id', v_actor,
      'staff_role', 'super_admin',
      'grant_status', 'active',
      'verification', 'supabase_phone_otp'
    )
  );

  update private.company_admin_bootstrap_state
  set completed_at = now(), completed_for = v_actor
  where singleton = true and completed_at is null;

  if not found then
    raise exception 'First Super Admin setup was already consumed' using errcode = '42501';
  end if;

  return v_actor;
end;
$function$;

revoke all on function public.claim_lokli_company_super_admin(text, text) from public, anon, service_role;
grant execute on function public.claim_lokli_company_super_admin(text, text) to authenticated;

comment on table private.company_admin_owner_bootstrap_config is
  'Private one-time owner phone allowlist; the phone number itself is never returned to browser roles.';
comment on function public.claim_lokli_company_super_admin(text, text) is
  'Claims the single first Super Admin only for the configured phone after Supabase has verified its SMS OTP.';
