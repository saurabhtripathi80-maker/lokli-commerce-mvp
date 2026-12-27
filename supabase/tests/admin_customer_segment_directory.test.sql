begin;
select plan(5);
select ok(to_regprocedure('public.get_lokli_company_admin_customer_directory(text,text,integer,integer)') is not null,'customer segment directory RPC exists');
select ok((select prosecdef and proconfig @> array['search_path=""']::text[] from pg_proc where oid='public.get_lokli_company_admin_customer_directory(text,text,integer,integer)'::regprocedure),'customer directory is a hardened definer function');
select ok(not has_function_privilege('anon','public.get_lokli_company_admin_customer_directory(text,text,integer,integer)','EXECUTE'),'anonymous users cannot list customer accounts');
select ok(has_function_privilege('authenticated','public.get_lokli_company_admin_customer_directory(text,text,integer,integer)','EXECUTE'),'authenticated callers can invoke permission-checked customer directory');
select ok(position('active_company_admin_read_permission_required' in pg_get_functiondef('public.get_lokli_company_admin_customer_directory(text,text,integer,integer)'::regprocedure))>0,'customer directory checks active Admin read permission and revocation');
select * from finish();
rollback;
