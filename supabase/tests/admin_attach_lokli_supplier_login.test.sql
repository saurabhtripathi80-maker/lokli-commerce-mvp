begin;
select plan(7);

select ok(
  to_regprocedure('public.admin_attach_lokli_supplier_login(uuid,uuid,text)') is not null,
  'Admin supplier login-link RPC exists'
);

select ok(
  not has_function_privilege('anon','public.admin_attach_lokli_supplier_login(uuid,uuid,text)','EXECUTE')
  and has_function_privilege('authenticated','public.admin_attach_lokli_supplier_login(uuid,uuid,text)','EXECUTE'),
  'RPC is unavailable to anonymous users and callable only through authenticated role checks'
);

select ok(
  position('has_platform_dispute_permission' in pg_get_functiondef('public.admin_attach_lokli_supplier_login(uuid,uuid,text)'::regprocedure)) > 0
  and position('platform.supplier.manage' in pg_get_functiondef('public.admin_attach_lokli_supplier_login(uuid,uuid,text)'::regprocedure)) > 0,
  'RPC verifies the active scoped Company Admin supplier-management permission'
);

select ok(
  position('organization_type' in pg_get_functiondef('public.admin_attach_lokli_supplier_login(uuid,uuid,text)'::regprocedure)) > 0
  and position('supplier' in pg_get_functiondef('public.admin_attach_lokli_supplier_login(uuid,uuid,text)'::regprocedure)) > 0,
  'RPC only links supplier organisations'
);

select ok(
  position('manufacturer_profiles' in pg_get_functiondef('public.admin_attach_lokli_supplier_login(uuid,uuid,text)'::regprocedure)) > 0,
  'manufacturer organisations remain excluded from supplier-only linking'
);

select ok(
  position('company_admin_audit_events' in pg_get_functiondef('public.admin_attach_lokli_supplier_login(uuid,uuid,text)'::regprocedure)) > 0
  and position('supplier.login_created' in pg_get_functiondef('public.admin_attach_lokli_supplier_login(uuid,uuid,text)'::regprocedure)) > 0,
  'supplier login creation is audit logged'
);

select ok(
  position('^[A-Z0-9._-]{4,32}$' in pg_get_functiondef('public.admin_attach_lokli_supplier_login(uuid,uuid,text)'::regprocedure)) > 0,
  'supplier login-link RPC accepts the same 4–32 character Login ID contract as Admin onboarding'
);

select * from finish();
rollback;
