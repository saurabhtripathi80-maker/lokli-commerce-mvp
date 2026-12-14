begin;
select plan(9);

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
  and has_table_privilege('service_role', 'private.company_admin_grants', 'INSERT')
  and has_table_privilege('service_role', 'private.company_admin_grants', 'UPDATE'),
  'only the server service role has grant-registry data access'
);

select ok(
  not has_table_privilege('anon', 'private.company_admin_audit_events', 'SELECT')
  and not has_table_privilege('authenticated', 'private.company_admin_audit_events', 'SELECT')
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

select * from finish();
rollback;
