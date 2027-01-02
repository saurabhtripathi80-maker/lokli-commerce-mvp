create or replace function private.reprice_lokli_order_item_after_substitution()
returns trigger language plpgsql set search_path=''
as $function$
declare v_gross bigint; v_discount bigint; v_net bigint;
begin
 if new.unavailable_quantity < old.unavailable_quantity then
   v_gross:=round(new.accepted_quantity*new.unit_price_paise)::bigint;
   v_discount:=case when new.discount_paise>0 and new.quantity>0
     then least(round(new.discount_paise*new.accepted_quantity/new.quantity)::bigint,v_gross) else 0 end;
   v_net:=greatest(0,v_gross-v_discount);
   new.line_total_paise:=v_net;
   new.tax_paise:=case when new.gst_rate_snapshot>0
     then round(v_net-(v_net/(1+new.gst_rate_snapshot/100)))::bigint else 0 end;
   new.fulfilment_status:=case
     when new.unavailable_quantity>0 and new.accepted_quantity>0 then 'partially_available'
     when new.unavailable_quantity>0 then 'unavailable'
     when new.reserved_quantity>0 then 'reserved'
     when new.accepted_quantity>0 then 'available'
     else 'pending' end;
 end if;
 return new;
end;
$function$;
revoke all on function private.reprice_lokli_order_item_after_substitution() from public,anon,authenticated;
drop trigger if exists reprice_lokli_order_item_after_substitution on public.store_order_items;
create trigger reprice_lokli_order_item_after_substitution
before update of unavailable_quantity on public.store_order_items
for each row execute function private.reprice_lokli_order_item_after_substitution();
