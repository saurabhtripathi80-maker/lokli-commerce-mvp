-- Lokli Phase 8B: atomic customer checkout across multiple stores.
-- All totals are derived from the current published offers, never trusted from the browser.
-- Store delivery fees and payment gateway settlement remain separate follow-up integrations.

create or replace function public.place_lokli_checkout(
  p_address_id uuid,
  p_customer_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_customer_id uuid := (select auth.uid());
  v_cart_id uuid;
  v_address jsonb;
  v_checkout_id uuid;
  v_checkout_number text;
  v_order_id uuid;
  v_order_number text;
  v_item_count integer;
  v_valid_count integer;
  v_group_subtotal bigint := 0;
  v_group_tax bigint := 0;
  v_store_subtotal bigint;
  v_store_tax bigint;
  v_line_gross bigint;
  v_line_tax bigint;
  v_order_count integer := 0;
  v_orders jsonb := '[]'::jsonb;
  v_store record;
  v_item record;
begin
  if v_customer_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_address_id is null then
    raise exception 'A delivery address is required' using errcode = '22023';
  end if;
  if p_customer_note is not null and length(btrim(p_customer_note)) > 500 then
    raise exception 'Customer note must be 500 characters or fewer' using errcode = '22023';
  end if;

  select pg_catalog.jsonb_build_object(
    'recipient_name', a.recipient_name, 'phone', a.phone,
    'address_line1', a.address_line1, 'address_line2', a.address_line2,
    'landmark', a.landmark, 'locality', a.locality, 'city', a.city,
    'state', a.state, 'postal_code', a.postal_code,
    'delivery_instructions', a.delivery_instructions
  ) into v_address
  from public.customer_addresses a
  where a.id = p_address_id and a.user_id = v_customer_id;
  if v_address is null then
    raise exception 'Delivery address not found for this customer' using errcode = '42501';
  end if;

  select c.id into v_cart_id
  from public.carts c
  where c.customer_id = v_customer_id and c.status = 'active'
  for update;
  if v_cart_id is null then
    raise exception 'No active cart found' using errcode = 'P0002';
  end if;

  select count(*)::integer into v_item_count
  from public.cart_items ci where ci.cart_id = v_cart_id;
  if v_item_count = 0 then
    raise exception 'Cart is empty' using errcode = '22023';
  end if;

  perform 1 from public.cart_items ci where ci.cart_id = v_cart_id for update;

  perform 1
  from public.cart_items ci
  join public.store_product_offers o on o.id = ci.offer_id
  join public.stores s on s.id = o.store_id
  join public.organizations org on org.id = s.organization_id
  join public.product_skus sku on sku.id = o.sku_id
  join public.products p on p.id = sku.product_id
  join public.retailer_assortments ra
    on ra.retailer_organization_id = s.organization_id and ra.sku_id = sku.id
  where ci.cart_id = v_cart_id and ci.store_id = o.store_id and ci.sku_id = o.sku_id
    and o.status = 'published' and o.available_for_sale = true
    and s.status = 'active' and org.status = 'active' and org.organization_type = 'retailer'
    and sku.status = 'active' and p.status = 'active'
    and ra.status in ('selected', 'active')
  for share of o, s, org, sku, p, ra;

  select count(*)::integer into v_valid_count
  from public.cart_items ci
  join public.store_product_offers o on o.id = ci.offer_id
  join public.stores s on s.id = o.store_id
  join public.organizations org on org.id = s.organization_id
  join public.product_skus sku on sku.id = o.sku_id
  join public.products p on p.id = sku.product_id
  join public.retailer_assortments ra
    on ra.retailer_organization_id = s.organization_id and ra.sku_id = sku.id
  where ci.cart_id = v_cart_id and ci.store_id = o.store_id and ci.sku_id = o.sku_id
    and o.status = 'published' and o.available_for_sale = true
    and s.status = 'active' and org.status = 'active' and org.organization_type = 'retailer'
    and sku.status = 'active' and p.status = 'active'
    and ra.status in ('selected', 'active');
  if v_valid_count <> v_item_count then
    raise exception 'One or more cart items are no longer available. Refresh your cart.' using errcode = '23514';
  end if;

  select
    coalesce(sum(pg_catalog.round(o.selling_price_paise * ci.quantity)::bigint), 0),
    coalesce(sum(case when sku.gst_rate > 0 then
      pg_catalog.round(pg_catalog.round(o.selling_price_paise * ci.quantity)
        - (pg_catalog.round(o.selling_price_paise * ci.quantity) / (1 + sku.gst_rate / 100)))::bigint
      else 0 end), 0)
  into v_group_subtotal, v_group_tax
  from public.cart_items ci
  join public.store_product_offers o on o.id = ci.offer_id
  join public.product_skus sku on sku.id = ci.sku_id
  where ci.cart_id = v_cart_id;

  v_checkout_number := 'LK' || pg_catalog.to_char(pg_catalog.now(), 'YYMMDD')
    || pg_catalog.upper(pg_catalog.substr(pg_catalog.replace(pg_catalog.gen_random_uuid()::text, '-', ''), 1, 8));
  insert into public.checkout_groups (
    customer_id, checkout_number, status, payment_status,
    item_subtotal_paise, discount_total_paise, delivery_total_paise, tax_total_paise, grand_total_paise
  ) values (
    v_customer_id, v_checkout_number, 'placed', 'pending',
    v_group_subtotal, 0, 0, v_group_tax, v_group_subtotal
  ) returning id into v_checkout_id;

  for v_store in
    select s.id as store_id, s.organization_id
    from public.cart_items ci
    join public.stores s on s.id = ci.store_id
    where ci.cart_id = v_cart_id
    group by s.id, s.organization_id
    order by s.id
  loop
    select
      coalesce(sum(pg_catalog.round(o.selling_price_paise * ci.quantity)::bigint), 0),
      coalesce(sum(case when sku.gst_rate > 0 then
        pg_catalog.round(pg_catalog.round(o.selling_price_paise * ci.quantity)
          - (pg_catalog.round(o.selling_price_paise * ci.quantity) / (1 + sku.gst_rate / 100)))::bigint
        else 0 end), 0)
    into v_store_subtotal, v_store_tax
    from public.cart_items ci
    join public.store_product_offers o on o.id = ci.offer_id
    join public.product_skus sku on sku.id = ci.sku_id
    where ci.cart_id = v_cart_id and ci.store_id = v_store.store_id;

    v_order_number := 'LS' || pg_catalog.to_char(pg_catalog.now(), 'YYMMDD')
      || pg_catalog.upper(pg_catalog.substr(pg_catalog.replace(pg_catalog.gen_random_uuid()::text, '-', ''), 1, 8));
    insert into public.store_orders (
      checkout_group_id, store_id, organization_id, customer_id, order_number,
      status, payment_status, item_subtotal_paise, discount_total_paise,
      delivery_fee_paise, tax_total_paise, grand_total_paise, delivery_address_snapshot, customer_note
    ) values (
      v_checkout_id, v_store.store_id, v_store.organization_id, v_customer_id, v_order_number,
      'placed', 'pending', v_store_subtotal, 0, 0, v_store_tax, v_store_subtotal,
      v_address, nullif(btrim(p_customer_note), '')
    ) returning id into v_order_id;

    for v_item in
      select ci.offer_id, ci.sku_id, ci.quantity, o.selling_price_paise,
        p.title, p.brand_name, sku.sku_code, sku.barcode, sku.pack_size_label,
        sku.quantity_unit, sku.gst_rate
      from public.cart_items ci
      join public.store_product_offers o on o.id = ci.offer_id
      join public.product_skus sku on sku.id = ci.sku_id
      join public.products p on p.id = sku.product_id
      where ci.cart_id = v_cart_id and ci.store_id = v_store.store_id
      order by ci.created_at, ci.id
    loop
      v_line_gross := pg_catalog.round(v_item.selling_price_paise * v_item.quantity)::bigint;
      v_line_tax := case when v_item.gst_rate > 0
        then pg_catalog.round(v_line_gross - (v_line_gross / (1 + v_item.gst_rate / 100)))::bigint
        else 0 end;
      insert into public.store_order_items (
        store_order_id, store_id, offer_id, sku_id, product_title_snapshot,
        brand_name_snapshot, sku_code_snapshot, barcode_snapshot, pack_size_snapshot,
        quantity_unit_snapshot, gst_rate_snapshot, quantity, unit_price_paise,
        discount_paise, tax_paise, line_total_paise
      ) values (
        v_order_id, v_store.store_id, v_item.offer_id, v_item.sku_id, v_item.title,
        v_item.brand_name, v_item.sku_code, v_item.barcode, v_item.pack_size_label,
        v_item.quantity_unit, v_item.gst_rate, v_item.quantity, v_item.selling_price_paise,
        0, v_line_tax, v_line_gross
      );
    end loop;

    v_order_count := v_order_count + 1;
    v_orders := v_orders || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
      'store_order_id', v_order_id, 'store_id', v_store.store_id,
      'order_number', v_order_number, 'item_subtotal_paise', v_store_subtotal,
      'tax_total_paise', v_store_tax, 'payment_status', 'pending'
    ));
  end loop;

  update public.carts set status = 'converted' where id = v_cart_id;
  return pg_catalog.jsonb_build_object(
    'checkout_group_id', v_checkout_id, 'checkout_number', v_checkout_number,
    'customer_id', v_customer_id, 'store_order_count', v_order_count,
    'item_subtotal_paise', v_group_subtotal, 'tax_total_paise', v_group_tax,
    'delivery_total_paise', 0, 'grand_total_paise', v_group_subtotal,
    'payment_status', 'pending', 'store_orders', v_orders
  );
end;
$$;

revoke all on function public.place_lokli_checkout(uuid, text) from public, anon;
grant execute on function public.place_lokli_checkout(uuid, text) to authenticated;
comment on function public.place_lokli_checkout(uuid, text) is
'Atomically converts the authenticated customer active multi-store cart into one customer checkout group and one private child order per store. Server-calculated prices and GST-inclusive tax extraction. No payment capture, delivery-fee calculation, or stock reservation.';
