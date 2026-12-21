begin;
select plan(7);

select ok(
  to_regprocedure('public.get_lokli_customer_all_retailer_products_v1()') is not null,
  'all-retailer customer product feed RPC exists'
);

select ok(
  to_regprocedure('public.search_lokli_customer_marketplace_v1(text)') is not null,
  'customer product and mart search RPC exists'
);

select ok(
  has_function_privilege('anon', 'public.get_lokli_customer_all_retailer_products_v1()', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.get_lokli_customer_all_retailer_products_v1()', 'EXECUTE'),
  'public customer product feed is callable by anonymous and authenticated customers'
);

select ok(
  has_function_privilege('anon', 'public.search_lokli_customer_marketplace_v1(text)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.search_lokli_customer_marketplace_v1(text)', 'EXECUTE'),
  'public customer marketplace search is callable by anonymous and authenticated customers'
);

select ok(
  position('store_id' in pg_get_function_result('public.get_lokli_customer_all_retailer_products_v1()'::regprocedure)) > 0
  and position('store_name' in pg_get_function_result('public.get_lokli_customer_all_retailer_products_v1()'::regprocedure)) > 0
  and position('category' in pg_get_function_result('public.get_lokli_customer_all_retailer_products_v1()'::regprocedure)) > 0,
  'all-retailer product feed identifies its mart and product category'
);

select ok(
  position('available_quantity' in pg_get_function_result('public.get_lokli_customer_all_retailer_products_v1()'::regprocedure)) = 0
  and position('on_hand_quantity' in pg_get_function_result('public.search_lokli_customer_marketplace_v1(text)'::regprocedure)) = 0,
  'public product feed and search do not expose exact stock quantities'
);

select ok(
  position('p.owner_store_id' in lower(pg_get_functiondef('public.get_lokli_customer_all_retailer_products_v1()'::regprocedure))) = 0
  and position('spo.status=''published''' in regexp_replace(lower(pg_get_functiondef('public.get_lokli_customer_all_retailer_products_v1()'::regprocedure)), '\s+', '', 'g')) > 0
  and position('s.status=''active''' in regexp_replace(lower(pg_get_functiondef('public.get_lokli_customer_all_retailer_products_v1()'::regprocedure)), '\s+', '', 'g')) > 0
  and position('o.status=''active''' in regexp_replace(lower(pg_get_functiondef('public.get_lokli_customer_all_retailer_products_v1()'::regprocedure)), '\s+', '', 'g')) > 0,
  'customer feed excludes retailer-owned draft products until store and offer are published and active'
);

select * from finish();
rollback;
