begin;
select plan(5);

select ok(
  to_regprocedure('public.get_lokli_company_admin_workspace_snapshot()') is not null,
  'unified Company Admin workspace snapshot RPC exists'
);

select ok(
  has_function_privilege('authenticated', 'public.get_lokli_company_admin_workspace_snapshot()', 'EXECUTE')
  and not has_function_privilege('anon', 'public.get_lokli_company_admin_workspace_snapshot()', 'EXECUTE'),
  'only authenticated browser sessions can request the Admin snapshot'
);

select ok(
  (select p.prosecdef from pg_proc p where p.oid = 'public.get_lokli_company_admin_workspace_snapshot()'::regprocedure),
  'snapshot executes with controlled definer privileges'
);

select ok(
  position('auth.uid()' in pg_get_functiondef('public.get_lokli_company_admin_workspace_snapshot()'::regprocedure)) > 0
  and position('company_admin_grants' in pg_get_functiondef('public.get_lokli_company_admin_workspace_snapshot()'::regprocedure)) > 0,
  'snapshot enforces the signed-in Company Admin grant'
);

select ok(
  position('retailer_supplier_relationships' in pg_get_functiondef('public.get_lokli_company_admin_workspace_snapshot()'::regprocedure)) > 0
  and position('supplier_login_accounts' in pg_get_functiondef('public.get_lokli_company_admin_workspace_snapshot()'::regprocedure)) > 0,
  'supplier overview reuses the retailer supplier relationship and existing login registry'
);

select * from finish();
rollback;
