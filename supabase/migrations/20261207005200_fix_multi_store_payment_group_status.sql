do $repair$
declare
  v_def text;
  v_patched text;
  v_new_order text := $order$
update public.checkout_groups cg
set payment_status=case
  when exists(select 1 from public.store_orders so where so.checkout_group_id=v_order.checkout_group_id and so.payment_status='cod_due') then 'cod_due'
  when exists(select 1 from public.store_orders so where so.checkout_group_id=v_order.checkout_group_id and so.payment_status in ('pending','authorized','failed')) then 'pending'
  when not exists(select 1 from public.store_orders so where so.checkout_group_id=v_order.checkout_group_id and so.payment_status<>'refunded') then 'refunded'
  when exists(select 1 from public.store_orders so where so.checkout_group_id=v_order.checkout_group_id and so.payment_status in ('partially_refunded','refunded')) then 'partially_refunded'
  else 'paid'
end
where cg.id=v_order.checkout_group_id;
$order$;
  v_new_sync text := $sync$
update public.checkout_groups cg
set payment_status=case
  when exists(select 1 from public.store_orders so where so.checkout_group_id=v_checkout_group_id and so.payment_status='cod_due') then 'cod_due'
  when exists(select 1 from public.store_orders so where so.checkout_group_id=v_checkout_group_id and so.payment_status in ('pending','authorized','failed')) then 'pending'
  when not exists(select 1 from public.store_orders so where so.checkout_group_id=v_checkout_group_id and so.payment_status<>'refunded') then 'refunded'
  when exists(select 1 from public.store_orders so where so.checkout_group_id=v_checkout_group_id and so.payment_status in ('partially_refunded','refunded')) then 'partially_refunded'
  else 'paid'
end
where cg.id=v_checkout_group_id;
$sync$;
begin
  select pg_catalog.pg_get_functiondef(
    'public.record_lokli_order_payment_collection(uuid,bigint,text,text,uuid)'::regprocedure
  ) into v_def;
  v_patched := pg_catalog.regexp_replace(
    v_def,
    E'update\\s+public\\.checkout_groups\\s+cg\\s+set\\s+payment_status\\s*=\\s*case.*?where\\s+cg\\.id\\s*=\\s*v_order\\.checkout_group_id\\s*;',
    v_new_order,
    'is'
  );
  if v_patched = v_def then
    raise exception 'COD group status block not found; refusing to patch';
  end if;
  execute v_patched;

  select pg_catalog.pg_get_functiondef(
    'public.record_lokli_pos_payment_refund(uuid,bigint,text,text,text,uuid)'::regprocedure
  ) into v_def;
  v_patched := pg_catalog.regexp_replace(
    v_def,
    E'update\\s+public\\.checkout_groups\\s+cg\\s+set\\s+payment_status\\s*=\\s*case.*?where\\s+cg\\.id\\s*=\\s*v_order\\.checkout_group_id\\s*;',
    v_new_order,
    'is'
  );
  if v_patched = v_def then
    raise exception 'Refund group status block not found; refusing to patch';
  end if;
  execute v_patched;

  select pg_catalog.pg_get_functiondef(
    'private.sync_online_order_billed_total()'::regprocedure
  ) into v_def;
  v_patched := pg_catalog.regexp_replace(
    v_def,
    E'update\\s+public\\.checkout_groups\\s+cg\\s+set\\s+payment_status\\s*=\\s*case.*?where\\s+cg\\.id\\s*=\\s*v_checkout_group_id\\s*;',
    v_new_sync,
    'is'
  );
  if v_patched = v_def then
    raise exception 'Online billing group status block not found; refusing to patch';
  end if;
  execute v_patched;
end;
$repair$;
