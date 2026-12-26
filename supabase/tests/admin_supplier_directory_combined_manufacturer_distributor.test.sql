begin;
select plan(8);

select ok(
  to_regprocedure('public.get_lokli_company_admin_supplier_directory(text,text,integer,integer)') is not null,
  'Company Admin supplier directory RPC exists'
);

select ok(
  position('manufacturer_distributor' in pg_get_functiondef('public.get_lokli_company_admin_supplier_directory(text,text,integer,integer)'::regprocedure)) > 0,
  'directory explicitly recognises combined manufacturer/distributor businesses'
);

select ok(
  position('connection_model' in pg_get_functiondef('public.get_lokli_company_admin_supplier_directory(text,text,integer,integer)'::regprocedure)) > 0,
  'directory returns the business connection model'
);

select ok(
  position('dispatch_responsibility' in pg_get_functiondef('public.get_lokli_company_admin_supplier_directory(text,text,integer,integer)'::regprocedure)) > 0,
  'directory returns dispatch responsibility'
);

select ok(
  position('not exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=o.id)' in pg_get_functiondef('public.get_lokli_company_admin_supplier_directory(text,text,integer,integer)'::regprocedure)) > 0,
  'manufacturer-only organisations remain excluded from supplier directory'
);

select ok(
  position('exists(select 1 from public.supplier_onboarding_details sod where sod.organization_id=o.id and sod.business_type=''manufacturer_distributor'')' in pg_get_functiondef('public.get_lokli_company_admin_supplier_directory(text,text,integer,integer)'::regprocedure)) > 0,
  'combined manufacturer/distributor organisations are included by onboarding capability'
);

select ok(
  (select prosecdef from pg_proc where oid='public.get_lokli_company_admin_supplier_directory(text,text,integer,integer)'::regprocedure),
  'supplier directory remains SECURITY DEFINER'
);

select ok(
  (select proconfig @> array['search_path=""'] from pg_proc where oid='public.get_lokli_company_admin_supplier_directory(text,text,integer,integer)'::regprocedure),
  'supplier directory retains an empty search_path'
);

select * from finish();
rollback;
