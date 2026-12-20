begin;
select plan(5);
select has_function('public','get_lokli_customer_all_retailer_products_v1',array[]::text[],
  'Customer catalogue RPC remains available');
select ok(
  position('o.status = ''active''' in pg_get_functiondef('public.get_lokli_customer_all_retailer_products_v1()'::regprocedure)) > 0
  and position('s.status = ''active''' in pg_get_functiondef('public.get_lokli_customer_all_retailer_products_v1()'::regprocedure)) > 0
  and position('spo.status = ''published''' in pg_get_functiondef('public.get_lokli_customer_all_retailer_products_v1()'::regprocedure)) > 0,
  'Public catalogue only includes active stores and published offers'
);
select ok(
  position('p.owner_store_id' in pg_get_functiondef('public.get_lokli_customer_all_retailer_products_v1()'::regprocedure)) = 0,
  'Draft-store owned products are not exposed through public catalogue'
);
select ok(
  has_function_privilege('anon','public.get_lokli_customer_all_retailer_products_v1()','EXECUTE')
  and has_function_privilege('authenticated','public.get_lokli_customer_all_retailer_products_v1()','EXECUTE'),
  'Guest and signed-in customer catalogue reads remain enabled'
);
select ok(
  position('spo.status = ''published''' in pg_get_functiondef('public.search_lokli_customer_marketplace_v1(text)'::regprocedure)) > 0
  and position('p.owner_store_id' in pg_get_functiondef('public.search_lokli_customer_marketplace_v1(text)'::regprocedure)) = 0
  and position('s.status = ''active''' in pg_get_functiondef('public.search_lokli_customer_marketplace_v1(text)'::regprocedure)) > 0,
  'Public marketplace search excludes draft stores and unpublished products'
);
select * from finish();
rollback;
