begin;
select plan(6);

select ok(
  to_regprocedure('private.create_lokli_order_pos_partial_sale(uuid,uuid,jsonb,text)') is not null,
  'private COD partial billing implementation exists'
);

select ok(
  exists(select 1 from pg_trigger where tgname='track_lokli_order_item_billed_quantity' and tgrelid='public.pos_sale_items'::regclass and not tgisinternal),
  'POS sale item trigger owns billed quantity progression'
);

select ok(
  position(
    'billed_quantity = oi.billed_quantity + new.quantity'
    in pg_get_functiondef('private.track_lokli_order_item_billed_quantity()'::regprocedure)
  ) > 0,
  'POS sale item trigger increments billed quantity exactly once'
);

select ok(
  position(
    'billed_quantity = oi.billed_quantity + (v_item.value->>''quantity'')::numeric'
    in pg_get_functiondef('private.create_lokli_order_pos_partial_sale(uuid,uuid,jsonb,text)'::regprocedure)
  ) = 0,
  'COD partial sale does not duplicate the trigger billed quantity increment'
);

select ok(
  position(
    'when oi.billed_quantity >= oi.accepted_quantity then ''billed'''
    in pg_get_functiondef('private.create_lokli_order_pos_partial_sale(uuid,uuid,jsonb,text)'::regprocedure)
  ) > 0,
  'fulfilment status uses the trigger-updated billed quantity'
);

select ok(
  position(
    'reserved_quantity = oi.reserved_quantity - (v_item.value->>''quantity'')::numeric'
    in pg_get_functiondef('private.create_lokli_order_pos_partial_sale(uuid,uuid,jsonb,text)'::regprocedure)
  ) > 0,
  'COD partial sale still releases the billed reserved quantity'
);

select * from finish();
rollback;
