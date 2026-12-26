begin;

select plan(5);

select ok(
  to_regprocedure('public.get_lokli_retailer_manufacturer_bulk_offers_v1(uuid)') is not null,
  'retailer manufacturer bulk-offer RPC exists'
);

select ok(
  (select prosecdef and proconfig @> array['search_path=""']::text[]
   from pg_proc
   where oid='public.get_lokli_retailer_manufacturer_bulk_offers_v1(uuid)'::regprocedure),
  'manufacturer bulk-offer RPC is a hardened security definer'
);

select ok(
  not has_function_privilege('anon','public.get_lokli_retailer_manufacturer_bulk_offers_v1(uuid)','EXECUTE')
  and has_function_privilege('authenticated','public.get_lokli_retailer_manufacturer_bulk_offers_v1(uuid)','EXECUTE'),
  'manufacturer bulk-offer RPC is authenticated-only'
);

select like(
  pg_get_functiondef('public.get_lokli_retailer_manufacturer_bulk_offers_v1(uuid)'::regprocedure),
  '%pl.valid_until is null or pl.valid_until>now()%',
  'only currently valid manufacturer price lists are returned'
);

select like(
  pg_get_functiondef('public.get_lokli_retailer_manufacturer_bulk_offers_v1(uuid)'::regprocedure),
  '%pli.retailer_organization_id is null or pli.retailer_organization_id=v_buyer%',
  'price tiers are limited to public or current retailer-specific rates'
);

select * from finish();
rollback;
