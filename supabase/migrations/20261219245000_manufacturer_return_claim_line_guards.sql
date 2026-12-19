create or replace function private.validate_manufacturer_return_claim_item_owner()
returns trigger language plpgsql set search_path=''
as $function$
declare v_claim private.manufacturer_return_claims%rowtype;
begin
 select * into v_claim from private.manufacturer_return_claims where id=new.claim_id;
 if not found then raise exception 'Return claim not found' using errcode='23503'; end if;
 if new.sku_id is not null and not exists(select 1 from public.manufacturer_product_listings mpl where mpl.manufacturer_organization_id=v_claim.manufacturer_organization_id and mpl.sku_id=new.sku_id) then
  raise exception 'Return claim SKU is not listed by this manufacturer' using errcode='23514';
 end if;
 if new.purchase_order_item_id is not null and not exists(
  select 1 from public.purchase_order_items poi join public.purchase_orders po on po.id=poi.purchase_order_id
  where poi.id=new.purchase_order_item_id and po.supplier_organization_id=v_claim.manufacturer_organization_id
   and po.buyer_organization_id=v_claim.buyer_organization_id
   and (v_claim.purchase_order_id is null or po.id=v_claim.purchase_order_id)
   and (new.sku_id is null or poi.sku_id=new.sku_id)
 ) then raise exception 'Return claim line must match the linked purchase order and SKU' using errcode='23514'; end if;
 return new;
end;$function$;
drop trigger if exists manufacturer_return_claim_item_owner_guard on private.manufacturer_return_claim_items;
create trigger manufacturer_return_claim_item_owner_guard before insert or update on private.manufacturer_return_claim_items
for each row execute function private.validate_manufacturer_return_claim_item_owner();

create or replace function private.validate_manufacturer_return_claim_amounts()
returns trigger language plpgsql set search_path=''
as $function$
begin
 if new.approved_amount_paise>new.requested_amount_paise then
  raise exception 'Approved claim amount cannot exceed requested amount' using errcode='23514';
 end if;
 return new;
end;$function$;
drop trigger if exists manufacturer_return_claim_amount_guard on private.manufacturer_return_claims;
create trigger manufacturer_return_claim_amount_guard before insert or update on private.manufacturer_return_claims
for each row execute function private.validate_manufacturer_return_claim_amounts();
