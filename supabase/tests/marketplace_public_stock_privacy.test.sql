begin;
select plan(5);

select ok(
  not has_function_privilege('anon', 'public.get_lokli_marketplace_store_catalog(uuid)', 'EXECUTE'),
  'anonymous users cannot call the legacy v1 catalogue RPC'
);

select ok(
  has_function_privilege('authenticated', 'public.get_lokli_marketplace_store_catalog(uuid)', 'EXECUTE'),
  'authenticated legacy v1 access remains compatible pending caller inventory and migration plan'
);

select ok(
  has_function_privilege('anon', 'public.get_lokli_marketplace_store_catalog_v2(uuid)', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.get_lokli_marketplace_store_catalog_v2(uuid)', 'EXECUTE'),
  'public marketplace v2 remains callable by anonymous and authenticated customers'
);

select ok(
  position('available_quantity' in pg_get_function_result('public.get_lokli_marketplace_store_catalog_v2(uuid)'::regprocedure)) = 0,
  'public marketplace v2 does not expose exact available quantity'
);

select ok(
  position('selling_price_paise' in pg_get_function_result('public.get_lokli_marketplace_store_catalog_v2(uuid)'::regprocedure)) > 0
  and position('image_path' in pg_get_function_result('public.get_lokli_marketplace_store_catalog_v2(uuid)'::regprocedure)) > 0,
  'public marketplace v2 retains customer-facing price and product image fields'
);

select * from finish();
rollback;
