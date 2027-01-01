begin;
select plan(4);
select has_function('public','preview_lokli_admin_manufacturer_distribution_route',array['uuid','text','uuid'],'Admin can preview territory routing for a PIN and optional SKU');
select ok(not has_function_privilege('anon','public.preview_lokli_admin_manufacturer_distribution_route(uuid,text,uuid)','EXECUTE')
 and has_function_privilege('authenticated','public.preview_lokli_admin_manufacturer_distribution_route(uuid,text,uuid)','EXECUTE'),'Route preview is authenticated-only');
select ok((select prosecdef and proconfig @> array['search_path=""']::text[] from pg_proc where oid='public.preview_lokli_admin_manufacturer_distribution_route(uuid,text,uuid)'::regprocedure),'Route preview uses a hardened security-definer function');
select ok((select provolatile='s' from pg_proc where oid='public.preview_lokli_admin_manufacturer_distribution_route(uuid,text,uuid)'::regprocedure),'Route preview is read-only/stable');
select * from finish();
rollback;
