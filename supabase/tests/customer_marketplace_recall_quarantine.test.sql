begin;
select plan(5);

select ok(
  position('public.inventory_batches' in pg_get_functiondef('public.get_lokli_customer_all_retailer_products_v1()'::regprocedure)) > 0
  and position('public.supplier_product_recall_lots' in pg_get_functiondef('public.get_lokli_customer_all_retailer_products_v1()'::regprocedure)) > 0
  and position('returned' in pg_get_functiondef('public.get_lokli_customer_all_retailer_products_v1()'::regprocedure)) > 0,
  'all-retailer customer catalogue subtracts active recalled retailer batches'
);

select ok(
  position('public.supplier_product_recall_lots' in pg_get_functiondef('public.get_lokli_marketplace_store_catalog(uuid)'::regprocedure)) > 0,
  'legacy store catalogue excludes active recalled retailer batch quantity'
);

select ok(
  position('public.supplier_product_recall_lots' in pg_get_functiondef('public.get_lokli_marketplace_store_catalog_v2(uuid)'::regprocedure)) > 0,
  'store catalogue v2 excludes active recalled retailer batch quantity'
);

select ok(
  position('public.supplier_product_recall_lots' in pg_get_functiondef('public.search_lokli_customer_marketplace_v1(text)'::regprocedure)) > 0,
  'customer marketplace search excludes active recalled retailer batch quantity'
);

select ok(
  has_function_privilege('anon','public.get_lokli_customer_all_retailer_products_v1()','EXECUTE')
  and has_function_privilege('anon','public.get_lokli_marketplace_store_catalog(uuid)','EXECUTE')
  and has_function_privilege('anon','public.get_lokli_marketplace_store_catalog_v2(uuid)','EXECUTE')
  and has_function_privilege('anon','public.search_lokli_customer_marketplace_v1(text)','EXECUTE'),
  'existing public marketplace read access remains available'
);

select * from finish();
rollback;
