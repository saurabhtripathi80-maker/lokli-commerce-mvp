begin;
select plan(3);

select ok(
  to_regprocedure('private.create_lokli_order_pos_partial_sale(uuid,uuid,jsonb,text)') is not null,
  'private COD partial billing implementation exists'
);

select ok(
  position(
    'billed_quantity = oi.billed_quantity + (v_item.value->>''quantity'')::numeric'
    in pg_get_functiondef('private.create_lokli_order_pos_partial_sale(uuid,uuid,jsonb,text)'::regprocedure)
  ) > 0,
  'each partial invoice advances the source order item billed quantity'
);

select ok(
  position(
    'oi.billed_quantity + (v_item.value->>''quantity'')::numeric >= oi.accepted_quantity'
    in pg_get_functiondef('private.create_lokli_order_pos_partial_sale(uuid,uuid,jsonb,text)'::regprocedure)
  ) > 0,
  'fulfilment status uses the post-invoice billed quantity'
);

select * from finish();
rollback;
