begin;
select plan(5);
select ok(to_regprocedure('public.admin_update_lokli_product_details(uuid,text,text,uuid,text)') is not null,'Admin product details update RPC exists');
select ok((select prosecdef and proconfig @> array['search_path=""']::text[] from pg_proc where oid='public.admin_update_lokli_product_details(uuid,text,text,uuid,text)'::regprocedure),'Product update RPC is hardened as a definer function');
select ok(not has_function_privilege('anon','public.admin_update_lokli_product_details(uuid,text,text,uuid,text)','EXECUTE'),'Anonymous users cannot edit catalogue products');
select ok(has_function_privilege('authenticated','public.admin_update_lokli_product_details(uuid,text,text,uuid,text)','EXECUTE'),'Authenticated callers can invoke permission-checked product edit');
select ok(position('platform.catalog.manage' in pg_get_functiondef('public.admin_update_lokli_product_details(uuid,text,text,uuid,text)'::regprocedure))>0 and position('company_admin.product.details_updated' in pg_get_functiondef('public.admin_update_lokli_product_details(uuid,text,text,uuid,text)'::regprocedure))>0,'Product edits require catalogue permission and create an audit event');
select * from finish();
rollback;
