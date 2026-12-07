do $repair$
declare
  v_sig text;
  v_def text;
  v_old_cod text := E'update public.checkout_groups cg set payment_status=case when not exists(select 1 from public.store_orders so where so.checkout_group_id=v_order.checkout_group_id and so.payment_status not in (''paid'',''refunded'')) then ''paid'' when exists(select 1 from public.store_orders so where so.checkout_group_id=v_order.checkout_group_id and so.payment_status=''cod_due'') then ''cod_due'' else ''pending'' end where cg.id=v_order.checkout_group_id;';
  v_new_cod text := E'update public.checkout_groups cg set payment_status=case\n      when exists(select 1 from public.store_orders so where so.checkout_group_id=v_order.checkout_group_id and so.payment_status=''cod_due'') then ''cod_due''\n      when exists(select 1 from public.store_orders so where so.checkout_group_id=v_order.checkout_group_id and so.payment_status in (''pending'',''authorized'',''failed'')) then ''pending''\n      when not exists(select 1 from public.store_orders so where so.checkout_group_id=v_order.checkout_group_id and so.payment_status<>''refunded'') then ''refunded''\n      when exists(select 1 from public.store_orders so where so.checkout_group_id=v_order.checkout_group_id and so.payment_status in (''partially_refunded'',''refunded'')) then ''partially_refunded''\n      else ''paid'' end where cg.id=v_order.checkout_group_id;';
  v_old_group text := E'case\n      when exists(select 1 from public.store_orders so where so.checkout_group_id=';
  v_old_tail text := E' and so.payment_status=''refunded'')\n           and not exists(select 1 from public.store_orders so where so.checkout_group_id=';
  v_new_case text;
begin
  v_sig:='public.record_lokli_order_payment_collection(uuid,bigint,text,text,uuid)';
  select pg_catalog.pg_get_functiondef(v_sig::regprocedure) into v_def;
  if pg_catalog.strpos(v_def,v_old_cod)=0 then raise exception 'COD group status block not found'; end if;
  v_def:=pg_catalog.replace(v_def,v_old_cod,v_new_cod);
  execute v_def;

  v_new_case:=E'case\n      when exists(select 1 from public.store_orders so where so.checkout_group_id=%s and so.payment_status=''cod_due'') then ''cod_due''\n      when exists(select 1 from public.store_orders so where so.checkout_group_id=%s and so.payment_status in (''pending'',''authorized'',''failed'')) then ''pending''\n      when not exists(select 1 from public.store_orders so where so.checkout_group_id=%s and so.payment_status<>''refunded'') then ''refunded''\n      when exists(select 1 from public.store_orders so where so.checkout_group_id=%s and so.payment_status in (''partially_refunded'',''refunded'')) then ''partially_refunded''\n      else ''paid'' end';

  foreach v_sig in array array[
    'private.sync_online_order_billed_total()',
    'public.record_lokli_pos_payment_refund(uuid,bigint,text,text,text,uuid)'
  ] loop
    select pg_catalog.pg_get_functiondef(v_sig::regprocedure) into v_def;
    if pg_catalog.strpos(v_def,'payment_status=''partially_refunded''')=0 then raise exception 'Refund group status block not found in %',v_sig; end if;
    if v_sig like 'private.%' then
      v_def:=pg_catalog.regexp_replace(v_def,
        'case[[:space:]]+when exists\(select 1 from public\.store_orders so where so\.checkout_group_id=v_checkout_group_id and so\.payment_status=''cod_due''\).*?else ''paid''[[:space:]]+end',
        pg_catalog.replace(v_new_case,'%s','v_checkout_group_id'),'gs');
    else
      v_def:=pg_catalog.regexp_replace(v_def,
        'case[[:space:]]+when exists\(select 1 from public\.store_orders so where so\.checkout_group_id=v_order\.checkout_group_id and so\.payment_status=''cod_due''\).*?else ''paid''[[:space:]]+end',
        pg_catalog.replace(v_new_case,'%s','v_order.checkout_group_id'),'gs');
    end if;
    execute v_def;
  end loop;
end;
$repair$;