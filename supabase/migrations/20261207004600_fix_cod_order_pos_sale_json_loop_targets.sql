do $repair$
declare
  v_def text;
  v_start integer;
  v_payment_loop integer;
  v_sale_items_loop text := 'for v_payment in select e.value from pg_catalog.jsonb_array_elements(v_sale_items) e(value) loop';
  v_payments_loop text := 'for v_payment in select e.value from pg_catalog.jsonb_array_elements(v_payments) e(value) loop';
  v_region text;
  v_tail text;
begin
  select pg_catalog.pg_get_functiondef('public.create_lokli_order_pos_sale(uuid,uuid,jsonb,text)'::regprocedure)
  into v_def;
  v_start := pg_catalog.strpos(v_def, v_sale_items_loop);
  v_payment_loop := pg_catalog.strpos(v_def, v_payments_loop);
  if v_start=0 or v_payment_loop=0 or v_payment_loop<=v_start then
    raise exception 'Expected POS order billing loops were not found; refusing to patch';
  end if;
  v_region := pg_catalog.substr(v_def, v_start, v_payment_loop-v_start);
  v_tail := pg_catalog.substr(v_def, v_payment_loop);
  v_region := pg_catalog.replace(v_region, v_sale_items_loop,
    'for v_item in select e.value from pg_catalog.jsonb_array_elements(v_sale_items) e(value) loop');
  v_region := pg_catalog.replace(v_region, 'v_payment.value->>', 'v_item.value->>');
  v_tail := pg_catalog.replace(v_tail, 'v_payment.value->>', 'v_payment->>');
  v_def := pg_catalog.substr(v_def,1,v_start-1) || v_region || v_tail;
  execute v_def;
end;
$repair$;