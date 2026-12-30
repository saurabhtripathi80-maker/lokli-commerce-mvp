begin;
select plan(4);

select ok(
  to_regprocedure('public.create_lokli_order_pos_sale(uuid,uuid,jsonb,text)') is not null,
  'online-order POS billing RPC exists'
);

select ok(
  position(
    'v_payment.value->>'
    in pg_get_functiondef('public.create_lokli_order_pos_sale(uuid,uuid,jsonb,text)'::regprocedure)
  ) = 0,
  'POS payment loop does not dereference a scalar JSONB variable as a record'
);

select ok(
  position(
    'v_payment->>''method'''
    in pg_get_functiondef('public.create_lokli_order_pos_sale(uuid,uuid,jsonb,text)'::regprocedure)
  ) > 0,
  'POS payment method is read from the JSONB payment value'
);

select ok(
  position(
    'v_payment->>''amount_paise'''
    in pg_get_functiondef('public.create_lokli_order_pos_sale(uuid,uuid,jsonb,text)'::regprocedure)
  ) > 0
  and position(
    'v_payment->>''reference_note'''
    in pg_get_functiondef('public.create_lokli_order_pos_sale(uuid,uuid,jsonb,text)'::regprocedure)
  ) > 0,
  'POS payment amount and reference are read from the JSONB payment value'
);

select * from finish();
rollback;
