begin;
select plan(5);
select ok(to_regprocedure('public.admin_update_lokli_supplier_details(uuid,text,text,text,text,text,text,text,text,text,text,text,text,text,text,text)') is not null,'Supplier details edit RPC exists');
select ok((select prosecdef and proconfig @> array['search_path=""']::text[] from pg_proc where oid='public.admin_update_lokli_supplier_details(uuid,text,text,text,text,text,text,text,text,text,text,text,text,text,text,text)'::regprocedure),'Supplier edit RPC is hardened as definer');
select ok(not has_function_privilege('anon','public.admin_update_lokli_supplier_details(uuid,text,text,text,text,text,text,text,text,text,text,text,text,text,text,text)','EXECUTE'),'Anonymous users cannot edit supplier records');
select ok(has_function_privilege('authenticated','public.admin_update_lokli_supplier_details(uuid,text,text,text,text,text,text,text,text,text,text,text,text,text,text,text)','EXECUTE'),'Authenticated callers can invoke permission-checked supplier edit');
select ok(position('platform.supplier.manage' in pg_get_functiondef('public.admin_update_lokli_supplier_details(uuid,text,text,text,text,text,text,text,text,text,text,text,text,text,text,text)'::regprocedure))>0 and position('company_admin.supplier.details_updated' in pg_get_functiondef('public.admin_update_lokli_supplier_details(uuid,text,text,text,text,text,text,text,text,text,text,text,text,text,text,text)'::regprocedure))>0,'Supplier edit requires supplier management permission and is audit logged');
select * from finish();
rollback;
