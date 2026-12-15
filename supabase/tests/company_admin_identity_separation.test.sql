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
  and has_function_privilege('authenticated', 'public.upsert_lokli_company_kpi_target(text,text,text,numeric,text,text,boolean)', 'EXECUTE')
  and position('auth.uid()' in pg_get_functiondef('public.list_lokli_company_kpi_targets()'::regprocedure)) > 0
  and position('kpi.manage' in pg_get_functiondef('public.upsert_lokli_company_kpi_target(text,text,text,numeric,text,text,boolean)'::regprocedure)) > 0,
  'KPI target RPCs are permission-gated against the caller own active grant'
);

select ok(
  position('company_admin_audit_events' in pg_get_functiondef('public.upsert_lokli_company_kpi_target(text,text,text,numeric,text,text,boolean)'::regprocedure)) > 0,
  'KPI target changes append an audit event'
);


select ok(
  exists (
    select 1 from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'private'
      and c.relname = 'company_admin_bootstrap_allowlist'
      and c.relrowsecurity
  )
  and not has_table_privilege('anon', 'private.company_admin_bootstrap_allowlist', 'SELECT')
  and not has_table_privilege('authenticated', 'private.company_admin_bootstrap_allowlist', 'SELECT')
  and not has_table_privilege('service_role', 'private.company_admin_bootstrap_allowlist', 'INSERT')
  and not has_table_privilege('service_role', 'private.company_admin_bootstrap_allowlist', 'UPDATE'),
  'bootstrap allowlist is private and cannot be directly mutated by API roles'
);

select ok(
  has_function_privilege('anon', 'private.prepare_company_admin_bootstrap(text)', 'EXECUTE')
  and has_function_privilege('authenticated', 'private.prepare_company_admin_bootstrap(text)', 'EXECUTE')
  and not has_function_privilege('service_role', 'private.prepare_company_admin_bootstrap(text)', 'EXECUTE')
  and position('admin@lokli.com' in pg_get_functiondef('private.prepare_company_admin_bootstrap(text)'::regprocedure)) > 0,
  'only the fixed company mailbox can be prepared without a developer-held token'
);

select ok(
  exists (
    select 1 from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'auth'
      and c.relname = 'users'
      and t.tgname = 'company_admin_identity_mark_before_insert'
      and not t.tgisinternal
      and (t.tgtype & 2) = 2
      and (t.tgtype & 4) = 4
  ),
  'company staff identity is marked by a BEFORE INSERT Auth trigger'
);

select ok(
  position('company_admin_bootstrap_allowlist' in pg_get_functiondef('private.mark_company_admin_identity_before_auth_insert()'::regprocedure)) > 0
  and position('raw_app_meta_data' in pg_get_functiondef('private.mark_company_admin_identity_before_auth_insert()'::regprocedure)) > 0
  and position('raw_user_meta_data' in pg_get_functiondef('private.mark_company_admin_identity_before_auth_insert()'::regprocedure)) = 0,
  'only the exact server-prepared company mailbox can receive the server-managed app metadata marker'
);

select ok(
  has_function_privilege('anon', 'public.prepare_lokli_company_admin_bootstrap(text)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.prepare_lokli_company_admin_bootstrap(text)', 'EXECUTE')
  and not has_function_privilege('service_role', 'public.prepare_lokli_company_admin_bootstrap(text)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.claim_lokli_company_admin_bootstrap()', 'EXECUTE')
  and not has_function_privilege('anon', 'public.claim_lokli_company_admin_bootstrap()', 'EXECUTE')
  and position('email_confirmed_at' in pg_get_functiondef('public.claim_lokli_company_admin_bootstrap()'::regprocedure)) > 0
  and position('admin@lokli.com' in pg_get_functiondef('public.claim_lokli_company_admin_bootstrap()'::regprocedure)) > 0,
  'first Admin claim is authenticated, mailbox-bound, verified-email-only, and one-time'
);


create temporary table company_admin_bootstrap_test_users (
  test_case text primary key,
  user_id uuid not null
) on commit drop;

insert into private.company_admin_bootstrap_allowlist(email)
values ('company-admin-bootstrap-test@example.test');

with inserted as (
  insert into auth.users (
    id, aud, role, email, encrypted_password, invited_at,
    raw_app_meta_data, raw_user_meta_data
  )
  values (
    gen_random_uuid(), 'authenticated', 'authenticated',
    'company-admin-bootstrap-test@example.test', '', now(),
    '{}'::jsonb, '{"full_name":"Bootstrap test"}'::jsonb
  )
  returning id
)
insert into pg_temp.company_admin_bootstrap_test_users(test_case, user_id)
select 'invitation', id from inserted;

select is(
  (select raw_app_meta_data ->> 'lokli_identity_type'
   from auth.users where id = (
     select user_id from pg_temp.company_admin_bootstrap_test_users where test_case = 'invitation'
   )),
  'company_staff',
  'a trusted Auth invitation receives the company_staff app metadata before AFTER INSERT triggers'
);

select is(
  (select count(*)::integer from public.profiles where id = (
    select user_id from pg_temp.company_admin_bootstrap_test_users where test_case = 'invitation'
  )),
  0,
  'the invited company staff identity does not receive a participant profile'
);

select is(
  (select count(*)::integer from public.wallet_accounts where user_id = (
    select user_id from pg_temp.company_admin_bootstrap_test_users where test_case = 'invitation'
  )),
  0,
  'the invited company staff identity does not receive a participant wallet'
);

select ok(
  exists (
    select 1 from private.company_admin_bootstrap_allowlist
    where email = 'company-admin-bootstrap-test@example.test'
      and consumed_at is not null
  ),
  'the invitation consumes its one-time email allowlist row'
);

with inserted as (
  insert into auth.users (
    id, aud, role, email, encrypted_password,
    raw_app_meta_data, raw_user_meta_data
  )
  values (
    gen_random_uuid(), 'authenticated', 'authenticated',
    'public-signup-bootstrap-test@example.test', '',
    '{}'::jsonb, '{"full_name":"Ordinary signup test"}'::jsonb
  )
  returning id
)
insert into pg_temp.company_admin_bootstrap_test_users(test_case, user_id)
select 'public_signup', id from inserted;

select is(
  (select raw_app_meta_data ->> 'lokli_identity_type'
   from auth.users where id = (
     select user_id from pg_temp.company_admin_bootstrap_test_users where test_case = 'public_signup'
   )),
  null::text,
  'an ordinary public signup cannot claim the company_staff identity marker'
);

select ok(
  not exists (
    select 1 from private.company_admin_bootstrap_allowlist
    where email = 'public-signup-bootstrap-test@example.test'
  ),
  'an ordinary public signup cannot create or consume a company allowlist entry'
);

select ok(
  exists (
    select 1 from public.profiles where id = (
      select user_id from pg_temp.company_admin_bootstrap_test_users where test_case = 'public_signup'
    )
  )
  and exists (
    select 1 from public.wallet_accounts where user_id = (
      select user_id from pg_temp.company_admin_bootstrap_test_users where test_case = 'public_signup'
    )
  ),
  'an unallowlisted public signup retains normal participant profile and wallet creation'
);

select ok(
  not (select prosecdef from pg_proc where oid = 'public.prepare_lokli_company_admin_bootstrap(text)'::regprocedure),
  'public bootstrap wrapper uses invoker rights while the private implementation owns the guarded definer boundary'
);

select * from finish();
rollback;
