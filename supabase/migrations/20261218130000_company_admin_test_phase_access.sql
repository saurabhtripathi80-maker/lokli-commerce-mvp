-- Test-phase Company Admin access is explicitly disabled by default.
-- Only the lokli-dev project is switched on manually after this migration.
-- If this migration is later applied to production, Admin self-grant remains disabled.

create table if not exists private.company_admin_test_mode (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false,
  updated_at timestamptz not null default now()
);

insert into private.company_admin_test_mode (singleton, enabled)
values (true, false)
on conflict (singleton) do nothing;

revoke all on table private.company_admin_test_mode from public, anon, authenticated;

create or replace function public.grant_lokli_company_admin_test_access()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_email text;
  v_before jsonb;
  v_after jsonb;
  v_permissions text[] := array[
    'staff.manage',
    'audit.read',
    'kpi.read',
    'kpi.manage',
    'support.disputes.read',
    'support.disputes.manage'
  ]::text[];
begin
  if v_actor is null then
    raise exception 'Sign in with an Admin test account first' using errcode = '28000';
  end if;

  if not exists (
    select 1
    from private.company_admin_test_mode
    where singleton = true and enabled = true
  ) then
    raise exception 'Company Admin test access is disabled in this environment' using errcode = '42501';
  end if;

  select lower(btrim(coalesce(u.email, '')))
  into v_email
  from auth.users u
  where u.id = v_actor
  for update;

  if not found or v_email = '' then
    raise exception 'A valid email account is required for Admin test access' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtext('lokli-company-admin-test-access'));

  select to_jsonb(g) into v_before
  from private.company_admin_grants g
  where g.user_id = v_actor;

  update auth.users
  set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb)
    || jsonb_build_object('lokli_identity_type', 'company_staff')
  where id = v_actor;

  insert into private.company_admin_grants (
    user_id, staff_role, permissions, grant_status, granted_by,
    grant_reason, granted_at, revoked_by, revoked_at, revoke_reason, updated_at
  ) values (
    v_actor, 'super_admin', v_permissions, 'active', v_actor,
    'Self-service Super Admin grant while lokli-dev test mode is enabled',
    now(), null, null, null, now()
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
  where g.user_id = v_actor;

  insert into private.company_admin_audit_events (
    actor_user_id, target_user_id, action, reason, before_state, after_state
  ) values (
    v_actor, v_actor,
    case when v_before is null then 'company_admin.test_access_grant' else 'company_admin.test_access_refresh' end,
    'Self-service Admin test access; environment flag enabled',
    v_before, v_after
  );

  return jsonb_build_object(
    'user_id', v_actor,
    'email', v_email,
    'staff_role', 'super_admin',
    'grant_status', 'active'
  );
end;
$function$;

revoke all on function public.grant_lokli_company_admin_test_access() from public, anon;
grant execute on function public.grant_lokli_company_admin_test_access() to authenticated;
