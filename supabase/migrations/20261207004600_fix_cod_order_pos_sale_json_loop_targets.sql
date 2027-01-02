-- The original patch was written for an older POS function body. The current
-- 20261207004500 migration already uses distinct sale-item and payment loop
-- variables. Keep this migration version for historical continuity, but make
-- it idempotent: accept the corrected function, or repair the known legacy form.
do $repair$
declare
  v_def text;
  v_start integer;
  v_payment_loop integer;
  v_legacy_sale_items_loop text := 'for v_payment in select e.value from pg_catalog.jsonb_array_elements(v_sale_items) e(value) loop';
  v_legacy_payments_loop text := 'for v_payment in select e.value from pg_catalog.jsonb_array_elements(v_payments) e(value) loop';
  v_current_sale_items_loop text := 'for v_item in select e.value from pg_catalog.jsonb_array_elements(v_sale_items) e(value) loop';
  v_current_payments_loop text := 'for v_payment in select e.value from pg_catalog.jsonb_array_elements(p_payments) e(value) loop';
  v_region text;
  v_tail text;
begin
  select pg_catalog.pg_get_functiondef(
    'public.create_lokli_order_pos_sale(uuid,uuid,jsonb,text)'::regprocedure
  ) into v_def;

  -- Fresh replay already has the correct loop targets; no patch is required.
  if pg_catalog.strpos(v_def, v_current_sale_items_loop) > 0
     and pg_catalog.strpos(v_def, v_current_payments_loop) > 0 then
    return;
  end if;

  -- Repair only the exact legacy form this migration was originally designed for.
  v_start := pg_catalog.strpos(v_def, v_legacy_sale_items_loop);
  v_payment_loop := pg_catalog.strpos(v_def, v_legacy_payments_loop);
  if v_start > 0 and v_payment_loop > v_start then
    v_region := pg_catalog.substr(v_def, v_start, v_payment_loop-v_start);
    v_tail := pg_catalog.substr(v_def, v_payment_loop);
    v_region := pg_catalog.replace(
      v_region,
      v_legacy_sale_items_loop,
      v_current_sale_items_loop
    );
    v_region := pg_catalog.replace(v_region, 'v_payment.value->>', 'v_item.value->>');
    v_tail := pg_catalog.replace(v_tail, 'v_payment.value->>', 'v_payment->>');
    v_def := pg_catalog.substr(v_def,1,v_start-1) || v_region || v_tail;
    execute v_def;

    select pg_catalog.pg_get_functiondef(
      'public.create_lokli_order_pos_sale(uuid,uuid,jsonb,text)'::regprocedure
    ) into v_def;
    if pg_catalog.strpos(v_def, v_current_sale_items_loop) = 0
       or pg_catalog.strpos(v_def, v_current_payments_loop) = 0 then
      raise exception 'POS order billing loop repair did not produce the expected function';
    end if;
    return;
  end if;

  raise exception 'Unexpected POS order billing function; refusing an unsafe automatic rewrite';
end;
$repair$;
