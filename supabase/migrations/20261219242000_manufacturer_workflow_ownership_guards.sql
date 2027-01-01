create or replace function private.validate_manufacturer_quality_check_owner()
returns trigger language plpgsql set search_path=''
as $function$
begin
 if not exists(select 1 from public.manufacturer_product_listings mpl where mpl.manufacturer_organization_id=new.manufacturer_organization_id and mpl.sku_id=new.sku_id) then
  raise exception 'Quality check SKU is not listed by this manufacturer' using errcode='23514';
 end if;
 if new.rejected_quantity>coalesce(new.inspected_quantity,new.rejected_quantity) then
  raise exception 'Rejected quantity cannot exceed inspected quantity' using errcode='23514';
 end if;
 return new;
end;$function$;
drop trigger if exists manufacturer_quality_check_owner_guard on private.manufacturer_quality_checks;
create trigger manufacturer_quality_check_owner_guard before insert or update on private.manufacturer_quality_checks
for each row execute function private.validate_manufacturer_quality_check_owner();

create or replace function private.validate_manufacturer_return_claim_owner()
returns trigger language plpgsql set search_path=''
as $function$
declare v_po public.purchase_orders%rowtype;
begin
 if new.purchase_order_id is not null then
  select * into v_po from public.purchase_orders where id=new.purchase_order_id;
  if not found or v_po.supplier_organization_id<>new.manufacturer_organization_id or v_po.buyer_organization_id<>new.buyer_organization_id then
   raise exception 'Return claim parties must match the linked purchase order' using errcode='23514';
  end if;
 end if;
 if new.invoice_id is not null then
  if not exists(select 1 from public.purchase_supplier_invoices i join public.purchase_orders po on po.id=i.purchase_order_id
   where i.id=new.invoice_id and po.supplier_organization_id=new.manufacturer_organization_id
   and (new.purchase_order_id is null or po.id=new.purchase_order_id)
   and po.buyer_organization_id=new.buyer_organization_id) then
   raise exception 'Invoice does not belong to this manufacturer and retailer pair' using errcode='23514';
  end if;
 end if;
 if new.status='credit_note_issued' and not exists(
  select 1 from public.supplier_invoice_adjustment_notes n
  where n.invoice_id=new.invoice_id and n.supplier_organization_id=new.manufacturer_organization_id
   and n.buyer_organization_id=new.buyer_organization_id and n.note_type='credit_note'
   and n.status in ('issued','accepted','applied')
 ) then
  raise exception 'A real supplier credit note must exist before closing this claim as credit note issued' using errcode='23514';
 end if;
 return new;
end;$function$;
drop trigger if exists manufacturer_return_claim_owner_guard on private.manufacturer_return_claims;
create trigger manufacturer_return_claim_owner_guard before insert or update on private.manufacturer_return_claims
for each row execute function private.validate_manufacturer_return_claim_owner();

create or replace function private.validate_manufacturer_recall_item_owner()
returns trigger language plpgsql set search_path=''
as $function$
declare v_org uuid;
begin
 select manufacturer_organization_id into v_org from private.manufacturer_product_recalls where id=new.recall_id;
 if v_org is null or not exists(select 1 from public.manufacturer_product_listings mpl where mpl.manufacturer_organization_id=v_org and mpl.product_id=new.product_id and (new.sku_id is null or mpl.sku_id=new.sku_id)) then
  raise exception 'Recall product/SKU must belong to the selected manufacturer' using errcode='23514';
 end if;
 return new;
end;$function$;
drop trigger if exists manufacturer_recall_item_owner_guard on private.manufacturer_product_recall_items;
create trigger manufacturer_recall_item_owner_guard before insert or update on private.manufacturer_product_recall_items
for each row execute function private.validate_manufacturer_recall_item_owner();

create or replace function private.validate_manufacturer_territory_warehouse()
returns trigger language plpgsql set search_path=''
as $function$
begin
 if new.warehouse_id is not null and not exists(select 1 from private.manufacturer_warehouses w where w.id=new.warehouse_id and w.manufacturer_organization_id=new.manufacturer_organization_id) then
  raise exception 'Territory warehouse must belong to the same manufacturer' using errcode='23514';
 end if;
 return new;
end;$function$;
drop trigger if exists manufacturer_territory_warehouse_guard on private.manufacturer_territories;
create trigger manufacturer_territory_warehouse_guard before insert or update on private.manufacturer_territories
for each row execute function private.validate_manufacturer_territory_warehouse();

create index if not exists manufacturer_return_claim_org_status_idx on private.manufacturer_return_claims(manufacturer_organization_id,status,created_at desc);
create index if not exists manufacturer_recall_org_status_idx on private.manufacturer_product_recalls(manufacturer_organization_id,status,created_at desc);
create index if not exists manufacturer_warehouse_org_active_idx on private.manufacturer_warehouses(manufacturer_organization_id,is_active);
create index if not exists manufacturer_territory_org_active_idx on private.manufacturer_territories(manufacturer_organization_id,is_active);
