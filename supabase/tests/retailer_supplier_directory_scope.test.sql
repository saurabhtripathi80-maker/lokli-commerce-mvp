begin;
select plan(5);
select ok(to_regprocedure('public.list_lokli_supplier_directory(uuid)') is not null,
  'retailer supplier directory RPC exists');
select ok((select prosecdef and proconfig @> array['search_path=""']::text[]
  from pg_proc where oid='public.list_lokli_supplier_directory(uuid)'::regprocedure),
  'retailer supplier directory is security-definer with an empty search path');
select ok(has_function_privilege('authenticated',
  'public.list_lokli_supplier_directory(uuid)','EXECUTE'),
  'authenticated retailer can call the permission-checked supplier directory');
select ok(not has_function_privilege('anon',
  'public.list_lokli_supplier_directory(uuid)','EXECUTE'),
  'anonymous users cannot enumerate retailer suppliers');
select ok(not has_function_privilege('service_role',
  'public.list_lokli_supplier_directory(uuid)','EXECUTE'),
  'service role does not use the browser-facing retailer directory RPC');
select * from finish();
rollback;
