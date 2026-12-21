-- Enforce recall quarantine before customer cart and retailer substitution writes.
-- This mirrors the marketplace read filter and the inventory reservation guard.

CREATE OR REPLACE FUNCTION public.add_lokli_cart_item(p_store_id uuid,p_sku_id uuid,p_quantity numeric DEFAULT 1)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare
 v_customer_id uuid := (select auth.uid()); v_cart_id uuid; v_offer_id uuid;
 v_available numeric; v_line_count integer; v_quantity_total numeric; v_subtotal bigint;
begin
 if v_customer_id is null then raise exception 'Please sign in before adding products to your cart.' using errcode='42501'; end if;
 if p_store_id is null or p_sku_id is null or p_quantity is null or p_quantity<=0 or p_quantity>9999 or p_quantity<>round(p_quantity,3) then
  raise exception 'Enter a valid quantity (up to 3 decimal places).' using errcode='22023';
 end if;
 select spo.id,greatest(0,coalesce(si.on_hand_quantity,0)-coalesce(si.reserved_quantity,0)-coalesce((
   select sum(b.remaining_quantity) from public.inventory_batches b
   where b.store_id=spo.store_id and b.sku_id=spo.sku_id and b.remaining_quantity>0
     and exists(select 1 from public.supplier_product_recall_lots rl
       where rl.source_type='retailer_inventory' and rl.source_record_id=b.id
         and rl.status not in ('returned','cleared'))
 ),0))
 into v_offer_id,v_available
 from public.store_product_offers spo
 join public.stores s on s.id=spo.store_id
 join public.organizations o on o.id=s.organization_id
 join public.product_skus ps on ps.id=spo.sku_id
 join public.products p on p.id=ps.product_id
 left join public.store_inventory si on si.store_id=spo.store_id and si.sku_id=spo.sku_id
 where spo.store_id=p_store_id and spo.sku_id=p_sku_id and spo.status='published' and spo.available_for_sale
 and s.status='active' and o.status='active' and o.organization_type='retailer' and ps.status='active' and p.status='active'
 for share of spo,s,o,ps,p;
 if v_offer_id is null then raise exception 'This product is no longer available from this store.' using errcode='P0002'; end if;
 select c.id into v_cart_id from public.carts c where c.customer_id=v_customer_id and c.status='active' for update;
 if v_cart_id is null then
  begin insert into public.carts(customer_id,status) values(v_customer_id,'active') returning id into v_cart_id;
  exception when unique_violation then select c.id into v_cart_id from public.carts c where c.customer_id=v_customer_id and c.status='active' for update; end;
 end if;
 perform 1 from public.cart_items ci where ci.cart_id=v_cart_id and ci.store_id=p_store_id and ci.sku_id=p_sku_id for update;
 if exists(select 1 from public.cart_items ci where ci.cart_id=v_cart_id and ci.store_id=p_store_id and ci.sku_id=p_sku_id and ci.quantity+p_quantity>v_available) then
  raise exception 'Requested quantity exceeds current available stock (%).',v_available using errcode='22023';
 end if;
 if not exists(select 1 from public.cart_items ci where ci.cart_id=v_cart_id and ci.store_id=p_store_id and ci.sku_id=p_sku_id) and p_quantity>v_available then
  raise exception 'Only % units are currently available. Please reduce the quantity.',v_available using errcode='22023';
 end if;
 insert into public.cart_items(cart_id,store_id,offer_id,sku_id,quantity) values(v_cart_id,p_store_id,v_offer_id,p_sku_id,p_quantity)
 on conflict(cart_id,store_id,sku_id) do update set quantity=public.cart_items.quantity+excluded.quantity,offer_id=excluded.offer_id,updated_at=pg_catalog.now();
 select count(*)::integer,coalesce(sum(ci.quantity),0),coalesce(sum(round(ci.quantity*spo.selling_price_paise)),0)::bigint
 into v_line_count,v_quantity_total,v_subtotal from public.cart_items ci join public.store_product_offers spo on spo.id=ci.offer_id where ci.cart_id=v_cart_id;
 return pg_catalog.jsonb_build_object('cart_id',v_cart_id,'line_count',v_line_count,'item_quantity_total',v_quantity_total,'item_subtotal_paise',v_subtotal);
end;
$function$;

CREATE OR REPLACE FUNCTION public.update_lokli_cart_item(p_cart_item_id uuid,p_quantity numeric)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare
 v_customer_id uuid := (select auth.uid()); v_cart_id uuid; v_store_id uuid; v_sku_id uuid;
 v_available numeric; v_line_count integer; v_quantity_total numeric; v_subtotal bigint;
begin
 if v_customer_id is null then raise exception 'Authentication required.' using errcode='42501'; end if;
 if p_cart_item_id is null or p_quantity is null or p_quantity<0 or p_quantity>9999 or p_quantity<>round(p_quantity,3) then
  raise exception 'Enter a valid quantity (0 to 3 decimal places).' using errcode='22023';
 end if;
 select c.id,ci.store_id,ci.sku_id into v_cart_id,v_store_id,v_sku_id
 from public.cart_items ci join public.carts c on c.id=ci.cart_id
 where ci.id=p_cart_item_id and c.customer_id=v_customer_id and c.status='active'
 for update of c,ci;
 if v_cart_id is null then raise exception 'Cart item was not found.' using errcode='P0002'; end if;
 if p_quantity=0 then
  delete from public.cart_items where id=p_cart_item_id;
 else
  select greatest(0,coalesce(si.on_hand_quantity,0)-coalesce(si.reserved_quantity,0)-coalesce((
    select sum(b.remaining_quantity) from public.inventory_batches b
    where b.store_id=v_store_id and b.sku_id=v_sku_id and b.remaining_quantity>0
      and exists(select 1 from public.supplier_product_recall_lots rl
        where rl.source_type='retailer_inventory' and rl.source_record_id=b.id
          and rl.status not in ('returned','cleared'))
  ),0))
  into v_available from public.store_inventory si where si.store_id=v_store_id and si.sku_id=v_sku_id for share;
  if not found then v_available:=0; end if;
  if not exists(
   select 1 from public.cart_items ci
   join public.store_product_offers spo on spo.id=ci.offer_id
   join public.stores s on s.id=spo.store_id
   join public.organizations o on o.id=s.organization_id
   join public.product_skus ps on ps.id=spo.sku_id
   join public.products p on p.id=ps.product_id
   where ci.id=p_cart_item_id and spo.status='published' and spo.available_for_sale
     and s.status='active' and o.status='active' and o.organization_type='retailer'
     and ps.status='active' and p.status='active'
  ) then raise exception 'This product is no longer available. Remove it from your cart.' using errcode='22023'; end if;
  if p_quantity>v_available then raise exception 'Only % units are currently available.',v_available using errcode='22023'; end if;
  update public.cart_items set quantity=p_quantity,updated_at=pg_catalog.now() where id=p_cart_item_id;
 end if;
 select count(*)::integer,coalesce(sum(ci.quantity),0),coalesce(sum(round(ci.quantity*spo.selling_price_paise)),0)::bigint
 into v_line_count,v_quantity_total,v_subtotal
 from public.cart_items ci join public.store_product_offers spo on spo.id=ci.offer_id where ci.cart_id=v_cart_id;
 return pg_catalog.jsonb_build_object('cart_id',v_cart_id,'line_count',v_line_count,'item_quantity_total',v_quantity_total,'item_subtotal_paise',v_subtotal);
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_lokli_order_substitution_catalog(p_store_order_id uuid,p_source_order_item_id uuid)
RETURNS TABLE(sku_id uuid,offer_id uuid,product_title text,brand_name text,sku_code text,barcode text,pack_size text,quantity_unit text,gst_rate numeric,selling_price_paise bigint,available_quantity numeric)
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare v_user uuid := (select auth.uid()); v_store uuid;
begin
 if v_user is null then raise exception 'Authentication required' using errcode='42501'; end if;
 select so.store_id into v_store from public.store_orders so
 where so.id=p_store_order_id and so.status in ('accepted','preparing') and so.billing_status='not_billed'
 and private.has_store_permission(so.store_id,'orders.manage');
 if v_store is null then raise exception 'Order cannot be modified or permission denied.' using errcode='42501'; end if;
 if not exists(select 1 from public.store_order_items oi where oi.id=p_source_order_item_id and oi.store_order_id=p_store_order_id and oi.store_id=v_store and oi.unavailable_quantity>0) then
  raise exception 'Source item has no unavailable quantity.' using errcode='22023';
 end if;
 return query
 select ps.id,spo.id,p.title,p.brand_name,ps.sku_code,ps.barcode,ps.pack_size_label,ps.quantity_unit,ps.gst_rate,spo.selling_price_paise,
 greatest(0,coalesce(si.on_hand_quantity,0)-coalesce(si.reserved_quantity,0)-coalesce((
   select sum(b.remaining_quantity) from public.inventory_batches b
   where b.store_id=spo.store_id and b.sku_id=spo.sku_id and b.remaining_quantity>0
     and exists(select 1 from public.supplier_product_recall_lots rl
       where rl.source_type='retailer_inventory' and rl.source_record_id=b.id
         and rl.status not in ('returned','cleared'))
 ),0))
 from public.store_product_offers spo
 join public.product_skus ps on ps.id=spo.sku_id
 join public.products p on p.id=ps.product_id
 join public.stores s on s.id=spo.store_id
 join public.organizations o on o.id=s.organization_id
 left join public.store_inventory si on si.store_id=spo.store_id and si.sku_id=spo.sku_id
 where spo.store_id=v_store and spo.status='published' and spo.available_for_sale
 and ps.status='active' and p.status='active' and s.status='active' and o.status='active'
 and greatest(0,coalesce(si.on_hand_quantity,0)-coalesce(si.reserved_quantity,0)-coalesce((
   select sum(b.remaining_quantity) from public.inventory_batches b
   where b.store_id=spo.store_id and b.sku_id=spo.sku_id and b.remaining_quantity>0
     and exists(select 1 from public.supplier_product_recall_lots rl
       where rl.source_type='retailer_inventory' and rl.source_record_id=b.id
         and rl.status not in ('returned','cleared'))
 ),0))>0
 and ps.id<>(select oi.sku_id from public.store_order_items oi where oi.id=p_source_order_item_id)
 order by p.title,ps.sku_code;
end;
$function$;

CREATE OR REPLACE FUNCTION public.create_lokli_order_substitution(p_store_order_id uuid,p_source_order_item_id uuid,p_replacement_sku_id uuid,p_quantity numeric)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare
 v_user uuid := (select auth.uid()); v_order public.store_orders%rowtype; v_source public.store_order_items%rowtype;
 v_offer public.store_product_offers%rowtype; v_sku public.product_skus%rowtype; v_product public.products%rowtype;
 v_available numeric; v_id uuid;
begin
 if v_user is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if p_store_order_id is null or p_source_order_item_id is null or p_replacement_sku_id is null or p_quantity is null or p_quantity<=0 or p_quantity<>round(p_quantity,3) then
  raise exception 'Choose a replacement and a valid quantity (up to 3 decimals).' using errcode='22023';
 end if;
 select * into v_order from public.store_orders where id=p_store_order_id for update;
 if not found or not private.has_store_permission(v_order.store_id,'orders.manage') then raise exception 'Order permission denied.' using errcode='42501'; end if;
 if v_order.status not in ('accepted','preparing') or v_order.billing_status<>'not_billed' then raise exception 'Substitutions are closed after billing or dispatch.' using errcode='23514'; end if;
 select * into v_source from public.store_order_items where id=p_source_order_item_id and store_order_id=v_order.id and store_id=v_order.store_id for update;
 if not found or v_source.unavailable_quantity<=0 then raise exception 'Source item has no unavailable quantity.' using errcode='22023'; end if;
 if p_quantity>v_source.unavailable_quantity then raise exception 'Replacement quantity cannot exceed unavailable quantity (%).',v_source.unavailable_quantity using errcode='22023'; end if;
 if exists(select 1 from public.store_order_substitution_proposals where source_order_item_id=v_source.id and status='pending') then raise exception 'A substitution proposal is already awaiting customer response.' using errcode='23505'; end if;
 select * into v_offer from public.store_product_offers where store_id=v_order.store_id and sku_id=p_replacement_sku_id and status='published' and available_for_sale for share;
 if not found then raise exception 'Replacement is not published by this store.' using errcode='P0002'; end if;
 select * into v_sku from public.product_skus where id=p_replacement_sku_id and status='active';
 select * into v_product from public.products where id=v_sku.product_id and status='active';
 if not found then raise exception 'Replacement SKU is inactive.' using errcode='P0002'; end if;
 if p_replacement_sku_id=v_source.sku_id then raise exception 'Choose a different replacement product.' using errcode='22023'; end if;
 select greatest(0,coalesce(si.on_hand_quantity,0)-coalesce(si.reserved_quantity,0)-coalesce((
   select sum(b.remaining_quantity) from public.inventory_batches b
   where b.store_id=v_order.store_id and b.sku_id=p_replacement_sku_id and b.remaining_quantity>0
     and exists(select 1 from public.supplier_product_recall_lots rl
       where rl.source_type='retailer_inventory' and rl.source_record_id=b.id
         and rl.status not in ('returned','cleared'))
 ),0))
 into v_available from public.store_inventory si
 where si.store_id=v_order.store_id and si.sku_id=p_replacement_sku_id for update;
 if not found then v_available:=0; end if;
 if v_available<p_quantity then raise exception 'Only % units of the replacement are available.',v_available using errcode='22023'; end if;
 insert into public.store_order_substitution_proposals(
 store_order_id,store_id,source_order_item_id,replacement_sku_id,replacement_offer_id,quantity,unit_price_paise,gst_rate,
 product_title_snapshot,brand_name_snapshot,sku_code_snapshot,barcode_snapshot,pack_size_snapshot,quantity_unit_snapshot,created_by
 ) values(v_order.id,v_order.store_id,v_source.id,v_sku.id,v_offer.id,p_quantity,v_offer.selling_price_paise,v_sku.gst_rate,
 v_product.title,v_product.brand_name,v_sku.sku_code,v_sku.barcode,v_sku.pack_size_label,v_sku.quantity_unit,v_user)
 returning id into v_id;
 insert into public.store_order_events(store_order_id,store_id,event_type,previous_status,new_status,note,metadata,created_by)
 values(v_order.id,v_order.store_id,'substitution_proposed',v_order.status,v_order.status,'Replacement option sent for customer approval',
 jsonb_build_object('proposal_id',v_id,'source_item_id',v_source.id,'replacement_sku_id',v_sku.id,'quantity',p_quantity),v_user);
 return jsonb_build_object('proposal_id',v_id,'status','pending','quantity',p_quantity,'unit_price_paise',v_offer.selling_price_paise);
end;
$function$;
