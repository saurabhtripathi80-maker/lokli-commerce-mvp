begin;
select plan(10);

select ok(
  to_regclass('private.platform_feedback') is not null,
  'feedback records are stored in the private schema'
);

select ok(
  not has_table_privilege('anon','private.platform_feedback','SELECT')
  and not has_table_privilege('authenticated','private.platform_feedback','SELECT')
  and not has_table_privilege('authenticated','private.platform_feedback','INSERT'),
  'browser roles cannot directly read or write feedback records'
);

select ok(
  has_function_privilege('authenticated','public.submit_lokli_platform_feedback(text,text,text,text,smallint)','EXECUTE')
  and not has_function_privilege('anon','public.submit_lokli_platform_feedback(text,text,text,text,smallint)','EXECUTE'),
  'authenticated participants can submit feedback but anonymous users cannot'
);

select ok(
  has_function_privilege('authenticated','public.list_lokli_company_admin_feedback(integer)','EXECUTE')
  and not has_function_privilege('anon','public.list_lokli_company_admin_feedback(integer)','EXECUTE'),
  'feedback listing RPC is authenticated only'
);

select ok(
  has_function_privilege('authenticated','public.admin_update_lokli_company_admin_feedback(uuid,text,text)','EXECUTE')
  and not has_function_privilege('anon','public.admin_update_lokli_company_admin_feedback(uuid,text,text)','EXECUTE'),
  'feedback triage RPC is authenticated only'
);

select ok(
  (select prosecdef from pg_proc where oid='public.list_lokli_company_admin_feedback(integer)'::regprocedure)
  and position('company_admin_grants' in pg_get_functiondef('public.list_lokli_company_admin_feedback(integer)'::regprocedure)) > 0,
  'feedback inbox is protected by Company Admin grants'
);

select ok(
  position('company_admin_audit_events' in pg_get_functiondef('public.admin_update_lokli_company_admin_feedback(uuid,text,text)'::regprocedure)) > 0,
  'feedback triage actions are audit logged'
);

select ok(
  position('auth.uid()' in pg_get_functiondef('public.submit_lokli_platform_feedback(text,text,text,text,smallint)'::regprocedure)) > 0,
  'feedback submitter identity is derived from the authenticated session'
);

select ok(
  position('organization_memberships' in pg_get_functiondef('public.submit_lokli_platform_feedback(text,text,text,text,smallint)'::regprocedure)) > 0,
  'retailer and supplier feedback requires an active organization membership'
);

select ok(
  position('o.organization_type = p_source_workspace' in pg_get_functiondef('public.submit_lokli_platform_feedback(text,text,text,text,smallint)'::regprocedure)) > 0,
  'feedback workspace type must match the member organization type'
);

select * from finish();
rollback;
