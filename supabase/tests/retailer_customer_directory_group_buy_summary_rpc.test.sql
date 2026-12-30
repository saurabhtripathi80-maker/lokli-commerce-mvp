begin;

select plan(7);

select is(
  pg_get_function_identity_arguments('public.get_lokli_market_group_buy_summary(uuid)'::regprocedure),
  'p_campaign_id uuid',
  'market group-buy summary exposes the named PostgREST argument'
);

select is(
  pg_get_function_identity_arguments('public.get_lokli_supplier_group_buy_summary(uuid)'::regprocedure),
  'p_campaign_id uuid',
  'supplier group-buy summary exposes the named PostgREST argument'
);

select ok(
  not has_function_privilege('anon','public.get_lokli_market_group_buy_summary(uuid)','execute')
  and has_function_privilege('authenticated','public.get_lokli_market_group_buy_summary(uuid)','execute'),
  'market summary remains authenticated-only'
);

select ok(
  not has_function_privilege('anon','public.get_lokli_supplier_group_buy_summary(uuid)','execute')
  and has_function_privilege('authenticated','public.get_lokli_supplier_group_buy_summary(uuid)','execute'),
  'supplier summary remains authenticated-only'
);

select alike(
  pg_get_functiondef('public.get_lokli_store_customers(uuid)'::regprocedure),
  '%from public.store_orders so%',
  'store customer directory reads canonical store orders'
);

select alike(
  pg_get_functiondef('public.get_lokli_store_customers(uuid)'::regprocedure),
  '%and ps.source_store_order_id is null%',
  'standalone POS sales remain included without duplicating online order billing'
);

select ok(
  not has_function_privilege('anon','public.get_lokli_store_customers(uuid)','execute')
  and has_function_privilege('authenticated','public.get_lokli_store_customers(uuid)','execute'),
  'store customer directory remains authenticated-only'
);

select * from finish();
rollback;
