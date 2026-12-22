begin;
select plan(7);

select ok(
  position('public.supplier_product_recall_lots' in pg_get_functiondef('public.add_lokli_cart_item(uuid,uuid,numeric)'::regprocedure)) > 0
  and position('returned' in pg_get_functiondef('public.add_lokli_cart_item(uuid,uuid,numeric)'::regprocedure)) > 0,
  'customer add-to-cart availability subtracts active recalled retailer batches'
);

select ok(
  position('public.supplier_product_recall_lots' in pg_get_functiondef('public.update_lokli_cart_item(uuid,numeric)'::regprocedure)) > 0,
  'customer cart quantity updates subtract active recalled retailer batches'
);

select ok(
  position('public.supplier_product_recall_lots' in pg_get_functiondef('public.get_lokli_order_substitution_catalog(uuid,uuid)'::regprocedure)) > 0,
  'retailer substitution catalogue excludes active recalled retailer batches'
);

select ok(
  position('public.supplier_product_recall_lots' in pg_get_functiondef('public.create_lokli_order_substitution(uuid,uuid,uuid,numeric)'::regprocedure)) > 0,
  'retailer substitution creation rejects recalled replacement stock'
);

select ok(
  has_function_privilege('authenticated','public.add_lokli_cart_item(uuid,uuid,numeric)','EXECUTE')
  and has_function_privilege('authenticated','public.update_lokli_cart_item(uuid,numeric)','EXECUTE')
  and has_function_privilege('authenticated','public.get_lokli_order_substitution_catalog(uuid,uuid)','EXECUTE')
  and has_function_privilege('authenticated','public.create_lokli_order_substitution(uuid,uuid,uuid,numeric)','EXECUTE')
  and not has_function_privilege('anon','public.add_lokli_cart_item(uuid,uuid,numeric)','EXECUTE')
  and not has_function_privilege('anon','public.update_lokli_cart_item(uuid,numeric)','EXECUTE'),
  'authenticated customer and retailer permissions remain intact; cart writes stay non-public'
);


select ok(
  position('ci.quantity into v_cart_id,v_store_id,v_sku_id,v_current_quantity' in lower(pg_get_functiondef('public.update_lokli_cart_item(uuid,numeric)'::regprocedure))) > 0
  and position('elsif p_quantity <= v_current_quantity then' in lower(pg_get_functiondef('public.update_lokli_cart_item(uuid,numeric)'::regprocedure))) > 0,
  'customers can reduce a cart line without requiring current stock or a published offer'
);

select ok(
  position('if p_quantity>v_available then' in lower(pg_get_functiondef('public.update_lokli_cart_item(uuid,numeric)'::regprocedure))) > position('elsif p_quantity <= v_current_quantity then' in lower(pg_get_functiondef('public.update_lokli_cart_item(uuid,numeric)'::regprocedure)))
  and position('rl.status not in' in lower(pg_get_functiondef('public.update_lokli_cart_item(uuid,numeric)'::regprocedure))) > 0,
  'quantity increases still require available non-recalled stock'
);

select * from finish();
rollback;
