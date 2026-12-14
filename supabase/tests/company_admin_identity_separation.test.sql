begin;
select plan(13);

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

select * from finish();
rollback;
