do $repair$
declare
  v_sig text;
  v_def text;
  v_old_cod text := E'update public.checkout_groups cg set payment_status=case\n      when not exists(select 1 from public.store_orders so where so.checkout_group_id=v_order.checkout_group_id and so.payment_status not in (''paid'',''refunded'')) then ''paid''\n      when exists(select 1 from public.store_orders so where so.checkout_group_id=v_order.checkout_group_id and so.payment_status=''cod_due'') then ''cod_due''\n      else ''pending'' end where cg.id=v_order.checkout_group_id;';
  v_new_order text := E'update public.checkout_groups cg set payment_status=case\n      when exists(select 1 from public.store_orders so where so.checkout_group_id=v_order.checkout_group_id and so.payment_status=''cod_due'') then ''cod_due''\n      when exists(select 1 from public.store_orders so where so.checkout_group_id=v_order.checkout_group_id and so.payment_status in (''pending'',''authorized'',''failed'')) then ''pending''\n      when not exists(select 1 from public.store_orders so where so.checkout_group_id=v_order.checkout_group_id and so.payment_status<>''refunded'') then ''refunded''\n      when exists(select 1 from public.store_orders so where so.checkout_group_id=v_order.checkout_group_id and so.payment_status in (''partially_refunded'',''refunded'')) then ''partially_refunded''\n      else ''paid'' end where cg.id=v_order.checkout_group_id;';
  v_old_refund_order text := E'update public.checkout_groups cg set payment_status=case\n      when exists(select 1 from public.store_orders so where so.checkout_group_id=v_order.checkout_group_id and so.payment_status=''cod_due'') then ''cod_due''\n      when exists(select 1 from public.store_orders so where so.checkout_group_id=v_order.checkout_group_id and so.payment_status in (''pending'',''authorized'',''failed'')) then ''pending''\n      when exists(select 1 from public.store_orders so where so.checkout_group_id=v_order.checkout_group_id and so.payment_status=''partially_refunded'') then ''partially_refunded''\n      when exists(select 1 from public.store_orders so where so.checkout_group_id=v_order.checkout_group_id and so.payment_status=''refunded'')\n           and not exists(select 1 from public.store_orders so where so.checkout_group_id=v_order.checkout_group_id and so.payment_status=''paid'') then ''refunded''\n      else ''paid''\n    end where cg.id=v_order.checkout_group_id;';
  v_new_sync text := E'update public.checkout_groups cg\n      set payment_status=case\n        when exists(select 1 from public.store_orders so where so.checkout_group_id=v_checkout_group_id and so.payment_status=''cod_due'') then ''cod_due''\n        when exists(select 1 from public.store_orders so where so.checkout_group_id=v_checkout_group_id and so.payment_status in (''pending'',''authorized'',''failed'')) then ''pending''\n        when not exists(select 1 from public.store_orders so where so.checkout_group_id=v_checkout_group_id and so.payment_status<>''refunded'') then ''refunded''\n        when exists(select 1 from public.store_orders so where so.checkout_group_id=v_checkout_group_id and so.payment_status in (''partially_refunded'',''refunded'')) then ''partially_refunded''\n        else ''paid''\n      end\n      where cg.id=v_checkout_group_id;';
  v_old_sync text := E'update public.checkout_groups cg\n      set payment_status=case\n        when exists(select 1 from public.store_orders so where so.checkout_group_id=v_checkout_group_id and so.payment_status=''cod_due'') then ''cod_due''\n        when exists(select 1 from public.store_orders so where so.checkout_group_id=v_checkout_group_id and so.payment_status in (''pending'',''authorized'',''failed'')) then ''pending''\n        when exists(select 1 from public.store_orders so where so.checkout_group_id=v_checkout_group_id and so.payment_status=''partially_refunded'') then ''partially_refunded''\n        when exists(select 1 from public.store_orders so where so.checkout_group_id=v_checkout_group_id and so.payment_status=''refunded'')\n             and not exists(select 1 from public.store_orders so where so.checkout_group_id=v_checkout_group_id and so.payment_status=''paid'') then ''refunded''\n        else ''paid''\n      end\n      where cg.id=v_checkout_group_id;';
begin
  v_sig:='public.record_lokli_order_payment_collection(uuid,bigint,text,text,uuid)';
  select pg_catalog.pg_get_functiondef(v_sig::regprocedure) into v_def;
  if pg_catalog.strpos(v_def,v_old_cod)=0 then raise exception 'COD group status block not found'; end if;
  v_def:=pg_catalog.replace(v_def,v_old_cod,v_new_order);
  execute v_def;

  v_sig:='public.record_lokli_pos_payment_refund(uuid,bigint,text,text,text,uuid)';
  select pg_catalog.pg_get_functiondef(v_sig::regprocedure) into v_def;
  if pg_catalog.strpos(v_def,v_old_refund_order)=0 then raise exception 'Refund group status block not found'; end if;
  v_def:=pg_catalog.replace(v_def,v_old_refund_order,v_new_order);
  execute v_def;

  v_sig:='private.sync_online_order_billed_total()';
  select pg_catalog.pg_get_functiondef(v_sig::regprocedure) into v_def;
  if pg_catalog.strpos(v_def,v_old_sync)=0 then raise exception 'Online billing group status block not found'; end if;
  v_def:=pg_catalog.replace(v_def,v_old_sync,v_new_sync);
  execute v_def;
end;
$repair$;