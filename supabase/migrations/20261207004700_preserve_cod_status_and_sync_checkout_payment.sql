create or replace function private.sync_online_order_billed_total()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_checkout_group_id uuid;
begin
  if new.source_store_order_id is not null then
    update public.store_orders
    set billing_status='billed',
        billed_total_paise=new.grand_total_paise,
        payment_status=case when payment_status in ('paid','cod_due') then payment_status else 'paid' end,
        updated_at=now()
    where id=new.source_store_order_id and store_id=new.store_id
    returning checkout_group_id into v_checkout_group_id;
    if v_checkout_group_id is not null then
      update public.checkout_groups cg
      set payment_status=case
        when not exists(select 1 from public.store_orders so where so.checkout_group_id=v_checkout_group_id and so.payment_status not in ('paid','refunded')) then 'paid'
        when exists(select 1 from public.store_orders so where so.checkout_group_id=v_checkout_group_id and so.payment_status='cod_due') then 'cod_due'
        else 'pending'
      end
      where cg.id=v_checkout_group_id;
    end if;
  end if;
  return new;
end;
$function$;

do $repair$
declare
  v_def text;
  v_old text := E'  if v_new_paid>=v_order.billed_total_paise then\n    update public.store_orders set payment_status=''paid'',updated_at=pg_catalog.now() where id=v_order.id;\n  end if;';
  v_new text := E'  if v_new_paid>=v_order.billed_total_paise then\n    update public.store_orders set payment_status=''paid'',updated_at=pg_catalog.now() where id=v_order.id;\n    update public.checkout_groups cg set payment_status=case\n      when not exists(select 1 from public.store_orders so where so.checkout_group_id=v_order.checkout_group_id and so.payment_status not in (''paid'',''refunded'')) then ''paid''\n      when exists(select 1 from public.store_orders so where so.checkout_group_id=v_order.checkout_group_id and so.payment_status=''cod_due'') then ''cod_due''\n      else ''pending'' end where cg.id=v_order.checkout_group_id;\n  end if;';
begin
  select pg_catalog.pg_get_functiondef('public.record_lokli_order_payment_collection(uuid,bigint,text,text,uuid)'::regprocedure) into v_def;
  if pg_catalog.strpos(v_def,v_old)=0 then raise exception 'Expected COD payment status update was not found; refusing to patch'; end if;
  v_def:=pg_catalog.replace(v_def,v_old,v_new);
  execute v_def;
end;
$repair$;