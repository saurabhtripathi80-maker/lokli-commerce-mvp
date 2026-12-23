begin;
select plan(4);

select ok(
  to_regprocedure('public.get_lokli_customer_cart_v1()') is not null,
  'customer cart read RPC exists'
);
select ok(
  position('auth.uid()' in pg_get_functiondef('public.get_lokli_customer_cart_v1()'::regprocedure)) > 0
  and position('c.customer_id = v_customer_id' in pg_get_functiondef('public.get_lokli_customer_cart_v1()'::regprocedure)) > 0
  and position('c.status = ''active''' in pg_get_functiondef('public.get_lokli_customer_cart_v1()'::regprocedure)) > 0,
  'cart read RPC is scoped to the authenticated customer active cart'
);
select ok(
  position('security definer' in lower(pg_get_functiondef('public.get_lokli_customer_cart_v1()'::regprocedure))) > 0
  and position('set search_path = ''''' in lower(pg_get_functiondef('public.get_lokli_customer_cart_v1()'::regprocedure))) > 0,
  'cart read RPC bypasses unrelated store RLS safely with an empty search path'
);
select ok(
  has_function_privilege('authenticated','public.get_lokli_customer_cart_v1()','EXECUTE')
  and not has_function_privilege('anon','public.get_lokli_customer_cart_v1()','EXECUTE')
  and not exists (
    select 1 from pg_proc p, lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
    where p.oid='public.get_lokli_customer_cart_v1()'::regprocedure
      and a.grantee=0 and a.privilege_type='EXECUTE'
  ),
  'cart read RPC is executable only by authenticated customers'
);

select * from finish();
rollback;
