create or replace function public.add_lokli_cart_item(
  p_store_id uuid,
  p_sku_id uuid,
  p_quantity numeric default 1
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_customer_id uuid := (select auth.uid());
  v_cart_id uuid;
  v_offer_id uuid;
  v_available numeric;
  v_item_count integer;
  v_subtotal bigint;
begin
  if v_customer_id is null then
    raise exception 'Please sign in before adding products to your cart.' using errcode = '42501';
  end if;
  if p_store_id is null or p_sku_id is null or p_quantity is null
     or p_quantity <= 0 or p_quantity > 9999 or p_quantity <> round(p_quantity, 3) then
    raise exception 'Enter a valid quantity (up to 3 decimal places).' using errcode = '22023';
  end if;

  select spo.id, greatest(0, coalesce(si.on_hand_quantity,0)-coalesce(si.reserved_quantity,0))
    into v_offer_id, v_available
  from public.store_product_offers spo
  join public.stores s on s.id=spo.store_id
  join public.organizations o on o.id=s.organization_id
  join public.product_skus ps on ps.id=spo.sku_id
  join public.products p on p.id=ps.product_id
  left join public.store_inventory si on si.store_id=spo.store_id and si.sku_id=spo.sku_id
  where spo.store_id=p_store_id and spo.sku_id=p_sku_id
    and spo.status='published' and spo.available_for_sale
    and s.status='active' and o.status='active' and o.organization_type='retailer'
    and ps.status='active' and p.status='active'
  for share of spo, s, o, ps, p;

  if v_offer_id is null then
    raise exception 'This product is no longer available from this store.' using errcode = 'P0002';
  end if;
  if v_available < p_quantity then
    raise exception 'Only % units are currently available. Please reduce the quantity.', v_available using errcode = '22023';
  end if;

  select c.id into v_cart_id from public.carts c
  where c.customer_id=v_customer_id and c.status='active'
  for update;

  if v_cart_id is null then
    begin
      insert into public.carts(customer_id,status)
      values(v_customer_id,'active') returning id into v_cart_id;
    exception when unique_violation then
      select c.id into v_cart_id from public.carts c
      where c.customer_id=v_customer_id and c.status='active'
      for update;
    end;
  end if;

  insert into public.cart_items(cart_id,store_id,offer_id,sku_id,quantity)
  values(v_cart_id,p_store_id,v_offer_id,p_sku_id,p_quantity)
  on conflict (cart_id,store_id,sku_id)
  do update set quantity=public.cart_items.quantity + excluded.quantity,
                offer_id=excluded.offer_id,
                updated_at=pg_catalog.now();

  select count(*)::integer,
         coalesce(sum(round(ci.quantity * spo.selling_price_paise)),0)::bigint
    into v_item_count,v_subtotal
  from public.cart_items ci
  join public.store_product_offers spo on spo.id=ci.offer_id
  where ci.cart_id=v_cart_id;

  return pg_catalog.jsonb_build_object(
    'cart_id',v_cart_id,'item_count',v_item_count,
    'item_subtotal_paise',v_subtotal,'added_quantity',p_quantity
  );
end;
$function$;

revoke all on function public.add_lokli_cart_item(uuid,uuid,numeric) from public, anon;
grant execute on function public.add_lokli_cart_item(uuid,uuid,numeric) to authenticated;
