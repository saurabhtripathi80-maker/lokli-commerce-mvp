BEGIN;
SELECT plan(4);

SELECT ok(
  pg_catalog.position(
    'retailer_assortments' IN pg_catalog.pg_get_functiondef('public.place_lokli_checkout(uuid,text)'::regprocedure)
  ) = 0,
  'checkout does not require a separate retailer assortment row for a store-owned offer'
);

SELECT ok(
  pg_catalog.position('o.status = ''published''' IN pg_catalog.pg_get_functiondef('public.place_lokli_checkout(uuid,text)'::regprocedure)) > 0
  AND pg_catalog.position('o.available_for_sale = true' IN pg_catalog.pg_get_functiondef('public.place_lokli_checkout(uuid,text)'::regprocedure)) > 0,
  'checkout still requires a published offer that is available for sale'
);

SELECT ok(
  pg_catalog.position('s.status = ''active''' IN pg_catalog.pg_get_functiondef('public.place_lokli_checkout(uuid,text)'::regprocedure)) > 0
  AND pg_catalog.position('org.status = ''active''' IN pg_catalog.pg_get_functiondef('public.place_lokli_checkout(uuid,text)'::regprocedure)) > 0
  AND pg_catalog.position('org.organization_type = ''retailer''' IN pg_catalog.pg_get_functiondef('public.place_lokli_checkout(uuid,text)'::regprocedure)) > 0,
  'checkout still requires an active retailer store and organization'
);

SELECT ok(
  pg_catalog.position('sku.status = ''active''' IN pg_catalog.pg_get_functiondef('public.place_lokli_checkout(uuid,text)'::regprocedure)) > 0
  AND pg_catalog.position('p.status = ''active''' IN pg_catalog.pg_get_functiondef('public.place_lokli_checkout(uuid,text)'::regprocedure)) > 0,
  'checkout still requires active SKU and product records'
);

SELECT * FROM finish();
ROLLBACK;
