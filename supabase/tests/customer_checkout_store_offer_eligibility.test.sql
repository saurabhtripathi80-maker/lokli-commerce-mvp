BEGIN;
SELECT plan(5);

SELECT ok(
  pg_catalog.strpos(
    pg_catalog.pg_get_functiondef('public.place_lokli_checkout(uuid,text)'::regprocedure),
    'retailer_assortments'
  ) = 0,
  'checkout does not require a separate retailer assortment row for a store-owned offer'
);

SELECT ok(
  pg_catalog.strpos(pg_catalog.pg_get_functiondef('public.place_lokli_checkout(uuid,text)'::regprocedure), 'o.status = ''published''') > 0
  AND pg_catalog.strpos(pg_catalog.pg_get_functiondef('public.place_lokli_checkout(uuid,text)'::regprocedure), 'o.available_for_sale = true') > 0,
  'checkout still requires a published offer that is available for sale'
);

SELECT ok(
  pg_catalog.strpos(pg_catalog.pg_get_functiondef('public.place_lokli_checkout(uuid,text)'::regprocedure), 's.status = ''active''') > 0
  AND pg_catalog.strpos(pg_catalog.pg_get_functiondef('public.place_lokli_checkout(uuid,text)'::regprocedure), 'org.status = ''active''') > 0
  AND pg_catalog.strpos(pg_catalog.pg_get_functiondef('public.place_lokli_checkout(uuid,text)'::regprocedure), 'org.organization_type = ''retailer''') > 0,
  'checkout still requires an active retailer store and organization'
);

SELECT ok(
  pg_catalog.strpos(pg_catalog.pg_get_functiondef('public.place_lokli_checkout(uuid,text)'::regprocedure), 'sku.status = ''active''') > 0
  AND pg_catalog.strpos(pg_catalog.pg_get_functiondef('public.place_lokli_checkout(uuid,text)'::regprocedure), 'p.status = ''active''') > 0,
  'checkout still requires active SKU and product records'
);

SELECT ok(
  pg_catalog.strpos(
    pg_catalog.pg_get_functiondef('public.place_lokli_checkout(uuid,text)'::regprocedure),
    'for share of o, s, org, sku, p, ra'
  ) = 0
  AND pg_catalog.strpos(
    pg_catalog.pg_get_functiondef('public.place_lokli_checkout(uuid,text)'::regprocedure),
    'for share of o, s, org, sku, p'
  ) > 0,
  'checkout lock list references only joined commercial records'
);

SELECT * FROM finish();
ROLLBACK;
