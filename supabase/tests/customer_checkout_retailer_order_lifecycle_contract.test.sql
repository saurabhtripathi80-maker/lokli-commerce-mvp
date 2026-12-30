begin;
select plan(13);

-- Customer cart: reducing/removing a line must remain possible after stock changes.
select ok(
  position('elsif p_quantity <= v_current_quantity' in pg_get_functiondef('public.update_lokli_cart_item(uuid,numeric)'::regprocedure)) > 0,
  'cart quantity reductions bypass stock availability checks'
);
select ok(
  position('if p_quantity=0 then' in pg_get_functiondef('public.update_lokli_cart_item(uuid,numeric)'::regprocedure)) > 0
  and position('delete from public.cart_items where id=p_cart_item_id' in pg_get_functiondef('public.update_lokli_cart_item(uuid,numeric)'::regprocedure)) > 0,
  'zero quantity removes the cart line'
);
select ok(
  position('if p_quantity>v_available then' in pg_get_functiondef('public.update_lokli_cart_item(uuid,numeric)'::regprocedure)) > 0
  and position('This product is no longer available' in pg_get_functiondef('public.update_lokli_cart_item(uuid,numeric)'::regprocedure)) > 0,
  'quantity increases still enforce sellable offer and stock availability'
);
select ok(
  has_function_privilege('authenticated','public.update_lokli_cart_item(uuid,numeric)','EXECUTE')
  and not has_function_privilege('anon','public.update_lokli_cart_item(uuid,numeric)','EXECUTE')
  and not exists (
    select 1 from pg_proc p, lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
    where p.oid='public.update_lokli_cart_item(uuid,numeric)'::regprocedure
      and a.grantee=0 and a.privilege_type='EXECUTE'
  ),
  'cart update RPC is restricted to authenticated users'
);

-- Checkout: retrying the same request must return the original checkout.
select ok(
  position('p_request_id is null' in pg_get_functiondef('public.place_lokli_checkout_v2(uuid,text,text,uuid)'::regprocedure)) > 0
  and position('pg_advisory_xact_lock' in pg_get_functiondef('public.place_lokli_checkout_v2(uuid,text,text,uuid)'::regprocedure)) > 0,
  'checkout requires a request ID and serializes duplicate requests'
);
select ok(
  position('checkout_request_id = p_request_id' in pg_get_functiondef('public.place_lokli_checkout_v2(uuid,text,text,uuid)'::regprocedure)) > 0
  and position('idempotent_replay' in pg_get_functiondef('public.place_lokli_checkout_v2(uuid,text,text,uuid)'::regprocedure)) > 0,
  'checkout retries replay the existing checkout group'
);
select ok(
  position('p_payment_method is distinct from ''cod''' in pg_get_functiondef('public.place_lokli_checkout_v2(uuid,text,text,uuid)'::regprocedure)) > 0,
  'checkout does not imply online payment support'
);
select ok(
  position('place_lokli_checkout_v2' in pg_get_functiondef('public.place_lokli_checkout_with_coupon(uuid,text,text,uuid,text,uuid)'::regprocedure)) > 0,
  'coupon checkout uses the same idempotent checkout implementation'
);

-- Retailer lifecycle: order acceptance reserves available stock and records unavailable units.
select ok(
  position('''accept''' in pg_get_functiondef('public.manage_lokli_store_order(uuid,text,text)'::regprocedure)) > 0
  and position('record_lokli_inventory_movement' in pg_get_functiondef('public.manage_lokli_store_order(uuid,text,text)'::regprocedure)) > 0,
  'retailer acceptance reserves stock through inventory movements'
);
select ok(
  position('unavailable_quantity' in pg_get_functiondef('public.manage_lokli_store_order(uuid,text,text)'::regprocedure)) > 0
  and position('partially_available' in pg_get_functiondef('public.manage_lokli_store_order(uuid,text,text)'::regprocedure)) > 0,
  'partial stock availability is represented on order lines'
);
select ok(
  position('''cancelled''' in pg_get_functiondef('public.manage_lokli_store_order(uuid,text,text)'::regprocedure)) > 0
  and position('''release''' in pg_get_functiondef('public.manage_lokli_store_order(uuid,text,text)'::regprocedure)) > 0,
  'cancellation releases reserved stock'
);
select ok(
  position('billing_status <> ''billed''' in pg_get_functiondef('public.manage_lokli_store_order(uuid,text,text)'::regprocedure)) > 0
  and position('Create the POS bill before dispatching this order' in pg_get_functiondef('public.manage_lokli_store_order(uuid,text,text)'::regprocedure)) > 0,
  'dispatch requires POS billing'
);

select ok(
  has_table_privilege('authenticated','public.checkout_groups','SELECT')
  and has_table_privilege('authenticated','public.store_orders','SELECT')
  and has_table_privilege('authenticated','public.store_order_items','SELECT')
  and not has_table_privilege('authenticated','public.checkout_groups','INSERT')
  and not has_table_privilege('authenticated','public.checkout_groups','UPDATE')
  and not has_table_privilege('authenticated','public.checkout_groups','DELETE')
  and not has_table_privilege('authenticated','public.store_orders','INSERT')
  and not has_table_privilege('authenticated','public.store_orders','UPDATE')
  and not has_table_privilege('authenticated','public.store_orders','DELETE')
  and not has_table_privilege('authenticated','public.store_order_items','INSERT')
  and not has_table_privilege('authenticated','public.store_order_items','UPDATE')
  and not has_table_privilege('authenticated','public.store_order_items','DELETE'),
  'order tables are read-only to authenticated clients; writes use permission-checked RPCs'
);

select * from finish();
rollback;
