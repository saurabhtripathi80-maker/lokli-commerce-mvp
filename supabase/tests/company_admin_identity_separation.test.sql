begin;
select plan(32);

select ok(
  exists (
    select 1 from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'private'
      and c.relname = 'company_admin_grants'
      and c.relrowsecurity
  ),
  'company Admin grant registry is private and RLS-enabled'
);

select ok(
  not has_table_privilege('anon', 'private.company_admin_grants', 'SELECT')
  and not has_table_privilege('authenticated', 'private.company_admin_grants', 'SELECT'),
  'participant browser roles cannot read company Admin grants'
);

select ok(
  has_table_privilege('service_role', 'private.company_admin_grants', 'SELECT')
  and not has_table_privilege('service_role', 'private.company_admin_grants', 'INSERT')
  and not has_table_privilege('service_role', 'private.company_admin_grants', 'UPDATE')
  and not has_table_privilege('service_role', 'private.company_admin_grants', 'DELETE'),
  'service role can inspect grants but cannot mutate the registry directly'
);

select ok(
  not has_table_privilege('anon', 'private.company_admin_audit_events', 'SELECT')
  and not has_table_privilege('authenticated', 'private.company_admin_audit_events', 'SELECT')
  and not has_table_privilege('service_role', 'private.company_admin_audit_events', 'INSERT')
  and not has_table_privilege('service_role', 'private.company_admin_audit_events', 'UPDATE')
  and not has_table_privilege('service_role', 'private.company_admin_audit_events', 'DELETE'),
  'audit events are not participant-readable or mutable by the server role'
);

select ok(
  has_function_privilege('authenticated', 'public.get_lokli_company_admin_grant()', 'EXECUTE')
  and not has_function_privilege('anon', 'public.get_lokli_company_admin_grant()', 'EXECUTE'),
  'only authenticated sessions can request their own company grant'
);

select ok(
  position('auth.uid()' in pg_get_functiondef('public.get_lokli_company_admin_grant()'::regprocedure)) > 0
  and position('p_user_id' in pg_get_functiondef('public.get_lokli_company_admin_grant()'::regprocedure)) = 0,
  'grant lookup is bound to auth.uid and accepts no caller-supplied identity'
);

select ok(
  position('raw_app_meta_data' in pg_get_functiondef('public.handle_new_auth_user()'::regprocedure)) > 0
  and position('company_staff' in pg_get_functiondef('public.handle_new_auth_user()'::regprocedure)) > 0,
  'canonical profile trigger skips server-marked company staff identities'
);

select ok(
  position('raw_app_meta_data' in pg_get_functiondef('private.handle_new_user()'::regprocedure)) > 0
  and position('company_staff' in pg_get_functiondef('private.handle_new_user()'::regprocedure)) > 0,
  'legacy duplicate profile trigger also skips server-marked company staff identities'
);

select ok(
  position('raw_app_meta_data' in pg_get_functiondef('private.create_lokli_wallet_for_new_user()'::regprocedure)) > 0
  and position('company_staff' in pg_get_functiondef('private.create_lokli_wallet_for_new_user()'::regprocedure)) > 0,
  'company staff signup does not create a participant wallet'
);



select ok(
  has_function_privilege('service_role', 'private.grant_company_admin(uuid,text,text[],text,uuid)', 'EXECUTE')
  and not has_function_privilege('anon', 'private.grant_company_admin(uuid,text,text[],text,uuid)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'private.grant_company_admin(uuid,text,text[],text,uuid)', 'EXECUTE')
  and has_function_privilege('service_role', 'private.revoke_company_admin(uuid,text,uuid)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'private.revoke_company_admin(uuid,text,uuid)', 'EXECUTE'),
  'only the server service role can invoke grant and revoke RPCs'
);

select ok(
  position('company_admin_audit_events' in pg_get_functiondef('private.grant_company_admin(uuid,text,text[],text,uuid)'::regprocedure)) > 0
  and position('company_admin_audit_events' in pg_get_functiondef('private.revoke_company_admin(uuid,text,uuid)'::regprocedure)) > 0,
  'grant and revoke RPCs append audit events'
);

select ok(
  position('raw_app_meta_data' in pg_get_functiondef('private.grant_company_admin(uuid,text,text[],text,uuid)'::regprocedure)) > 0
  and position('lokli_identity_type' in pg_get_functiondef('private.grant_company_admin(uuid,text,text[],text,uuid)'::regprocedure)) > 0
  and position('last active Super Admin' in pg_get_functiondef('private.revoke_company_admin(uuid,text,uuid)'::regprocedure)) > 0,
  'grant RPC requires a server-marked staff identity and revocation protects the last Super Admin'
);


select ok(
  exists (
    select 1 from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'private'
      and c.relname = 'company_admin_bootstrap_state'
      and c.relrowsecurity
  )
  and not has_table_privilege('service_role', 'private.company_admin_bootstrap_state', 'UPDATE'),
  'one-time bootstrap latch is private and cannot be reset directly by the service role'
);



select ok(
  has_function_privilege('service_role', 'public.grant_lokli_company_admin(uuid,text,text[],text,uuid)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.grant_lokli_company_admin(uuid,text,text[],text,uuid)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.grant_lokli_company_admin(uuid,text,text[],text,uuid)', 'EXECUTE')
  and has_function_privilege('service_role', 'public.revoke_lokli_company_admin(uuid,text,uuid)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.revoke_lokli_company_admin(uuid,text,uuid)', 'EXECUTE'),
  'public PostgREST grant/revoke wrappers remain service-role only'
);

select ok(
  has_function_privilege('authenticated', 'public.list_lokli_company_admin_staff()', 'EXECUTE')
  and position('auth.uid()' in pg_get_functiondef('public.list_lokli_company_admin_staff()'::regprocedure)) > 0
  and position('staff.manage' in pg_get_functiondef('public.list_lokli_company_admin_staff()'::regprocedure)) > 0,
  'staff listing requires the caller own active staff.manage grant'
);

select ok(
  has_function_privilege('authenticated', 'public.list_lokli_company_admin_audit_events(integer)', 'EXECUTE')
  and position('auth.uid()' in pg_get_functiondef('public.list_lokli_company_admin_audit_events(integer)'::regprocedure)) > 0
  and position('audit.read' in pg_get_functiondef('public.list_lokli_company_admin_audit_events(integer)'::regprocedure)) > 0,
  'audit listing requires the caller own active audit.read grant'
);

select ok(
  exists (
    select 1 from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'private'
      and c.relname = 'company_kpi_targets'
      and c.relrowsecurity
  )
  and not has_table_privilege('anon', 'private.company_kpi_targets', 'SELECT')
  and not has_table_privilege('authenticated', 'private.company_kpi_targets', 'SELECT')
  and not has_table_privilege('service_role', 'private.company_kpi_targets', 'INSERT'),
  'KPI target data is private and cannot be read or written directly'
);

select ok(
  has_function_privilege('authenticated', 'public.list_lokli_company_kpi_targets()', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.upsert_lokli_company_kpi_target(text,text,text,numeric,text,text,boolean,uuid,text,numeric,numeric)', 'EXECUTE')
  and position('auth.uid()' in pg_get_functiondef('public.list_lokli_company_kpi_targets()'::regprocedure)) > 0
  and position('kpi.manage' in pg_get_functiondef('public.upsert_lokli_company_kpi_target(text,text,text,numeric,text,text,boolean,uuid,text,numeric,numeric)'::regprocedure)) > 0,
  'KPI target RPCs are permission-gated against the caller own active grant'
);

select ok(
  position('company_admin_audit_events' in pg_get_functiondef('public.upsert_lokli_company_kpi_target(text,text,text,numeric,text,text,boolean,uuid,text,numeric,numeric)'::regprocedure)) > 0,
  'KPI target changes append an audit event'
);


select ok(
  to_regclass('private.company_admin_bootstrap_owner') is not null
  and exists (
    select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='private' and c.relname='company_admin_bootstrap_owner' and c.relrowsecurity
  ),
  'new owner identity configuration is private and RLS-enabled'
);

select ok(
  not has_table_privilege('anon', 'private.company_admin_bootstrap_owner', 'SELECT')
  and not has_table_privilege('authenticated', 'private.company_admin_bootstrap_owner', 'SELECT'),
  'browser roles cannot read the owner name or contact details'
);

select ok(
  not has_table_privilege('service_role', 'private.company_admin_bootstrap_owner', 'SELECT')
  and not has_table_privilege('service_role', 'private.company_admin_bootstrap_owner', 'INSERT')
  and not has_table_privilege('service_role', 'private.company_admin_bootstrap_owner', 'UPDATE'),
  'service role must use the privileged owner configuration function rather than direct table access'
);

select ok(
  has_function_privilege('service_role', 'private.configure_lokli_company_admin_owner(text,text,text)', 'EXECUTE')
  and not has_function_privilege('anon', 'private.configure_lokli_company_admin_owner(text,text,text)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'private.configure_lokli_company_admin_owner(text,text,text)', 'EXECUTE'),
  'only the service role can configure the first owner identity'
);

select ok(
  exists (
    select 1 from pg_trigger t
    join pg_class c on c.oid=t.tgrelid
    join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='auth' and c.relname='users'
      and t.tgname='company_admin_identity_mark_before_insert'
      and not t.tgisinternal and (t.tgtype & 2)=2 and (t.tgtype & 4)=4
  ),
  'company staff identity is marked by a BEFORE INSERT Auth trigger'
);

select ok(
  position('company_admin_bootstrap_owner' in pg_get_functiondef('private.mark_company_admin_identity_before_auth_insert()'::regprocedure)) > 0
  and position('raw_app_meta_data' in pg_get_functiondef('private.mark_company_admin_identity_before_auth_insert()'::regprocedure)) > 0
  and position('raw_user_meta_data' in pg_get_functiondef('private.mark_company_admin_identity_before_auth_insert()'::regprocedure)) = 0,
  'only the configured owner email can receive server-managed company_staff metadata while SMS is disabled'
);

select ok(
  to_regprocedure('public.lokli_company_admin_bootstrap_ready()') is not null
  and pg_get_function_result('public.lokli_company_admin_bootstrap_ready()'::regprocedure) = 'boolean'
  and not has_function_privilege('anon', 'public.lokli_company_admin_bootstrap_ready()', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.lokli_company_admin_bootstrap_ready()', 'EXECUTE')
  and not has_table_privilege('authenticated', 'private.company_admin_test_mode', 'SELECT')
  and exists (
    select 1 from pg_trigger t
    join pg_class c on c.oid=t.tgrelid
    join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='auth' and c.relname='users'
      and t.tgname='company_admin_test_identity_mark_before_insert'
      and not t.tgisinternal
  ),
  'legacy owner OTP probe is retired and dev test identity marking stays server-side'
);

select ok(
  not has_function_privilege('authenticated', 'public.claim_lokli_company_admin_bootstrap(text)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.claim_lokli_company_admin_bootstrap(text)', 'EXECUTE')
  and not has_function_privilege('service_role', 'public.claim_lokli_company_admin_bootstrap(text)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.grant_lokli_company_admin_test_access()', 'EXECUTE')
  and not has_function_privilege('anon', 'public.grant_lokli_company_admin_test_access()', 'EXECUTE'),
  'password-authenticated Admin test accounts use the dev-gated grant RPC instead of the retired OTP claim'
);

select ok(
  position('auth.uid()' in pg_get_functiondef('public.claim_lokli_company_admin_bootstrap(text)'::regprocedure)) > 0
  and position('email_confirmed_at' in pg_get_functiondef('public.claim_lokli_company_admin_bootstrap(text)'::regprocedure)) > 0
  and position('phone_confirmed_at' in pg_get_functiondef('public.claim_lokli_company_admin_bootstrap(text)'::regprocedure)) = 0
  and position('Mobile OTP is not enabled yet' in pg_get_functiondef('public.claim_lokli_company_admin_bootstrap(text)'::regprocedure)) > 0,
  'claim is tied to auth.uid and verified owner email only until SMS provider setup'
);

select ok(
  position('super_admin' in pg_get_functiondef('public.claim_lokli_company_admin_bootstrap(text)'::regprocedure)) > 0
  and position('company_admin_audit_events' in pg_get_functiondef('public.claim_lokli_company_admin_bootstrap(text)'::regprocedure)) > 0,
  'successful first-owner claim grants Super Admin and appends an audit event'
);

select ok(
  position('company_admin_bootstrap_state' in pg_get_functiondef('public.claim_lokli_company_admin_bootstrap(text)'::regprocedure)) > 0
  and position('consumed_at' in pg_get_functiondef('public.claim_lokli_company_admin_bootstrap(text)'::regprocedure)) > 0,
  'claim consumes the one-time bootstrap latch and owner record'
);

select ok(
  to_regclass('private.company_admin_bootstrap_allowlist') is null
  and to_regprocedure('private.prepare_company_admin_bootstrap(text)') is null
  and to_regprocedure('public.prepare_lokli_company_admin_bootstrap(text)') is null
  and to_regprocedure('public.claim_lokli_company_admin_bootstrap()') is null,
  'all previous fixed-email bootstrap functions and allowlist are removed'
);

select ok(
  position('admin@lokli.com' in pg_get_functiondef('public.claim_lokli_company_admin_bootstrap(text)'::regprocedure)) = 0
  and position('admin@lokli.com' in pg_get_functiondef('private.configure_lokli_company_admin_owner(text,text,text)'::regprocedure)) = 0,
  'new owner flow contains no hardcoded legacy mailbox'
);

select * from finish();
rollback;
