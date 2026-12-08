create or replace function private.sync_lokli_checkout_group_status()
returns trigger language plpgsql security definer set search_path=''
as $function$
declare v_group_id uuid := new.checkout_group_id;
begin
 update public.checkout_groups cg
 set status=case
   when not exists(select 1 from public.store_orders so where so.checkout_group_id=v_group_id and so.status not in ('delivered','rejected','cancelled')) then
     case when exists(select 1 from public.store_orders so where so.checkout_group_id=v_group_id and so.status='delivered')
       then 'completed' else 'cancelled' end
   when exists(select 1 from public.store_orders so where so.checkout_group_id=v_group_id and so.status in ('rejected','cancelled'))
     then 'partially_cancelled'
   else 'placed'
 end,
 item_subtotal_paise=x.subtotal,
 discount_total_paise=x.discount,
 tax_total_paise=x.tax,
 delivery_total_paise=x.delivery,
 grand_total_paise=greatest(0,x.subtotal-x.discount+x.delivery),
 updated_at=now()
 from (
   select coalesce(sum(so.item_subtotal_paise),0)::bigint subtotal,
     coalesce(sum(so.discount_total_paise),0)::bigint discount,
     coalesce(sum(so.tax_total_paise),0)::bigint tax,
     coalesce(sum(so.delivery_fee_paise),0)::bigint delivery
   from public.store_orders so
   where so.checkout_group_id=v_group_id and so.status not in ('rejected','cancelled')
 ) x
 where cg.id=v_group_id;
 return new;
end;
$function$;
