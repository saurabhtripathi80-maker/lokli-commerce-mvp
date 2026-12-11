begin;

select plan(4);

select ok(
  position('v_existing_store_id' in pg_get_functiondef('private.receive_lokli_purchase_order(uuid,uuid,uuid,jsonb,text)'::regprocedure)) > 0,
  'purchase receipt idempotency reads the original receiving store'
);

select ok(
  position('v_existing_store_id is distinct from p_store_id' in pg_get_functiondef('private.receive_lokli_purchase_order(uuid,uuid,uuid,jsonb,text)'::regprocedure)) > 0,
  'an existing receipt idempotency key is bound to the same store'
);

select ok(
  position('Idempotency key has already been used for another store' in pg_get_functiondef('private.receive_lokli_purchase_order(uuid,uuid,uuid,jsonb,text)'::regprocedure)) > 0,
  'cross-store receipt key reuse is rejected instead of returning another store GRN'
);

select ok(
  position('select id,store_id into v_receipt_id,v_existing_store_id' in pg_get_functiondef('private.receive_lokli_purchase_order(uuid,uuid,uuid,jsonb,text)'::regprocedure))
    < position('if v_po.status not in' in pg_get_functiondef('private.receive_lokli_purchase_order(uuid,uuid,uuid,jsonb,text)'::regprocedure)),
  'same-store retries are resolved before the PO state guard, including after full receipt'
);

select * from finish();
rollback;
