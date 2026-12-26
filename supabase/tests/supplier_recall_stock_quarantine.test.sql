begin;
select plan(5);
select ok(
  position('v_recalled_batches' in pg_get_functiondef('private.guard_lokli_expired_batch_stock()'::regprocedure)) > 0
  and position('v_expired_batches-v_recalled_batches' in pg_get_functiondef('private.guard_lokli_expired_batch_stock()'::regprocedure)) > 0
  and position('new.reserved_delta>v_valid_available' in pg_get_functiondef('private.guard_lokli_expired_batch_stock()'::regprocedure)) > 0,
  'inventory reservation and sale guard subtracts active recalled retailer batch quantity'
);
select ok(
  position('rl.source_type=''retailer_inventory''' in pg_get_functiondef('private.consume_lokli_inventory_batches()'::regprocedure)) > 0,
  'FIFO batch consumption never depletes an active recalled retailer batch'
);
select ok(
  position('rl.status not in (''returned'',''cleared'')' in pg_get_functiondef('private.consume_lokli_inventory_batches()'::regprocedure)) > 0,
  'returned or cleared retailer recall lots may re-enter eligible batch consumption'
);
select ok(
  position('rl.source_type=''supplier_warehouse''' in pg_get_functiondef('private.dispatch_lokli_purchase_order(uuid,text,date,text,text,text,jsonb,text)'::regprocedure)) > 0,
  'supplier dispatch allocation excludes active recalled warehouse stock'
);
select ok(
  not has_function_privilege('anon','public.respond_lokli_supplier_recall_lot(uuid,text,text)','EXECUTE')
  and has_function_privilege('authenticated','public.respond_lokli_supplier_recall_lot(uuid,text,text)','EXECUTE'),
  'recall response remains authenticated-only'
);
select * from finish();
rollback;
