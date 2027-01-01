begin;
select plan(5);

select ok(
  to_regprocedure('public.list_lokli_retailer_procurement_partners_v1(uuid)') is not null,
  'retailer procurement partner RPC exists'
);

select is(
  pg_get_function_result('public.list_lokli_retailer_procurement_partners_v1(uuid)'::regprocedure),
  'TABLE(id uuid, name text, legal_name text, gstin text, partner_type text)',
  'procurement partner RPC returns a typed supplier/manufacturer discriminator'
);

select ok(
  (select prosecdef and proconfig @> array['search_path=""']::text[]
   from pg_proc where oid='public.list_lokli_retailer_procurement_partners_v1(uuid)'::regprocedure),
  'procurement partner RPC is hardened with an empty search path'
);

select ok(
  not has_function_privilege('anon','public.list_lokli_retailer_procurement_partners_v1(uuid)','EXECUTE')
  and has_function_privilege('authenticated','public.list_lokli_retailer_procurement_partners_v1(uuid)','EXECUTE'),
  'procurement partner RPC is authenticated-only'
);

select alike(
  pg_get_functiondef('public.list_lokli_retailer_procurement_partners_v1(uuid)'::regprocedure),
  '%mp.onboarding_status=''approved''%',
  'manufacturer partners are included only after Admin approval'
);

select * from finish();
rollback;
