begin;
select plan(10);
select ok(position('manufacturer_distributor' in pg_get_functiondef('public.get_lokli_company_admin_supplier_directory(text,text,integer,integer)'::regprocedure))>0,'Combined manufacturer-distributors are surfaced in supplier directory');
select ok(position('manufacturer_distributor' in pg_get_functiondef('public.admin_set_lokli_supplier_status(uuid,text,text)'::regprocedure))>0,'Combined manufacturer-distributors can be managed through supplier status control');
select ok(position('manufacturer_distributor' in pg_get_functiondef('public.get_lokli_company_admin_supplier_operational_detail(uuid)'::regprocedure))>0,'Combined manufacturer-distributors can open supplier operational detail');
select ok(position('manufacturer_distributor' in pg_get_functiondef('public.get_lokli_company_admin_supplier_audit_history(uuid,integer)'::regprocedure))>0,'Combined manufacturer-distributors can open supplier audit history');
select ok(position('manufacturer_distributor' in pg_get_functiondef('public.get_lokli_company_admin_supplier_relationships(uuid)'::regprocedure))>0,'Combined manufacturer-distributors can open supplier retailer relationships');
select ok(not has_function_privilege('anon','public.admin_set_lokli_supplier_status(uuid,text,text)','EXECUTE'),'Supplier status control remains unavailable to anonymous users');
select ok(not has_function_privilege('anon','public.get_lokli_company_admin_supplier_operational_detail(uuid)','EXECUTE'),'Supplier operational detail remains unavailable to anonymous users');
select ok(not has_function_privilege('anon','public.get_lokli_company_admin_supplier_relationships(uuid)','EXECUTE'),'Supplier relationships remain unavailable to anonymous users');
select ok(position('manufacturer_distributor' in pg_get_functiondef('public.admin_attach_lokli_supplier_login(uuid,uuid,text)'::regprocedure))>0 and not has_function_privilege('anon','public.admin_attach_lokli_supplier_login(uuid,uuid,text)','EXECUTE'),'Supplier login linking supports combined manufacturer-distributors and remains non-public');
select ok(
 position('not exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=o.id)' in lower(pg_get_functiondef('public.get_lokli_company_admin_supplier_directory(text,text,integer,integer)'::regprocedure)))>0
 and position('not exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=o.id)' in lower(pg_get_functiondef('public.admin_set_lokli_supplier_status(uuid,text,text)'::regprocedure)))>0
 and position('not exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=o.id)' in lower(pg_get_functiondef('public.get_lokli_company_admin_supplier_operational_detail(uuid)'::regprocedure)))>0
 and position('not exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=o.id)' in lower(pg_get_functiondef('public.get_lokli_company_admin_supplier_audit_history(uuid,integer)'::regprocedure)))>0
 and position('not exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=o.id)' in lower(pg_get_functiondef('public.get_lokli_company_admin_supplier_relationships(uuid)'::regprocedure)))>0
 and position('not exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=o.id)' in lower(pg_get_functiondef('public.admin_attach_lokli_supplier_login(uuid,uuid,text)'::regprocedure)))>0,
 'Manufacturer-only organisations remain excluded from supplier operations while combined organisations are allowed'
);
select * from finish();
rollback;
