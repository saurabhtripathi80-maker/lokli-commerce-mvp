create or replace function public.add_lokli_cart_item(
  p_store_id uuid, p_sku_id uuid, p_quantity numeric default 1
)
returns jsonb language plpgsql security definer set search_path=''
as $function$
declare
 v_customer_id uuid := (select auth.uid()); v_cart_id uuid; v_offer_id uuid;
 v_available numeric; v_line_count integer; v_quantity_total numeric; v_subtotal bigint;
begin
 if v_customer_id is null then raise exception 'Please sign in before adding products to your cart.' using errcode='42501'; end if;
 if p_store_id is null or p_sku_id is null or p_quantity is null or p_quantity<=0 or p_quantity>9999 or p_quantity<>round(p_quantity,3) then
  raise exception 'Enter a valid quantity (up to 3 decimal places).' using errcode='22023';
 end if;
 select spo.id,greatest(0,coalesce(si.on_hand_quantity,0)-coalesce(si.reserved_quantity,0))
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

create or replace function public.update_lokli_cart_item(p_cart_item_id uuid,p_quantity numeric)
returns jsonb language plpgsql security definer set search_path=''
as $function$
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
  select greatest(0,coalesce(si.on_hand_quantity,0)-coalesce(si.reserved_quantity,0))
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

revoke all on function public.add_lokli_cart_item(uuid,uuid,numeric) from public,anon;
revoke all on function public.update_lokli_cart_item(uuid,numeric) from public,anon;
grant execute on function public.add_lokli_cart_item(uuid,uuid,numeric) to authenticated;
grant execute on function public.update_lokli_cart_item(uuid,numeric) to authenticated;
