-- Keep first-owner bootstrap email-only until the SMS provider is explicitly enabled.
-- The phone number remains private owner contact data, but phone verification cannot
-- mark a company identity or claim the first Super Admin during this phase.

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
      and new.email is not null
      and lower(btrim(new.email)) = o.owner_email
  ) then
    new.raw_app_meta_data :=
      coalesce(new.raw_app_meta_data, '{}'::jsonb)
      || jsonb_build_object('lokli_identity_type', 'company_staff');
  end if;
  return new;
end;
$function$;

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

  if not v_email_verified then
    raise exception 'Email OTP verification is required. Mobile OTP is not enabled yet.' using errcode = '42501';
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
    'Initial Lokli owner claim after verified email OTP',
    now(), null, null, null, now()
  );

  insert into private.company_admin_audit_events (
    actor_user_id, target_user_id, action, reason, before_state, after_state
  ) values (
    null, v_actor, 'company_admin.bootstrap',
    'Initial Lokli owner claim after verified email OTP',
    null,
    jsonb_build_object(
      'user_id', v_actor,
      'staff_role', 'super_admin',
      'grant_status', 'active',
      'verification_method', 'email_otp'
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

comment on function public.claim_lokli_company_admin_bootstrap(text) is
  'Grants the one and only first Super Admin after verified owner email OTP. Mobile OTP is intentionally disabled pending SMS provider setup.';
