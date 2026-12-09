-- Convert completed customer market-group-buy bookings into the existing COD store-order workflow.
-- Booking itself never reserves stock. The retailer's existing accept-order RPC reserves stock later.

alter table public.market_group_buy_bookings
  add column if not exists checkout_group_id uuid references public.checkout_groups(id) on delete restrict,
  add column if not exists store_order_id uuid references public.store_orders(id) on delete restrict,
  add column if not exists converted_at timestamptz,
  add column if not exists cancelled_at timestamptz;

alter table public.market_group_buy_bookings
  drop constraint if exists market_group_buy_bookings_status_check;
alter table public.market_group_buy_bookings
  add constraint market_group_buy_bookings_status_check
  check (status in ('booked','cancelled','converted'));

alter table public.market_group_buy_bookings
  drop constraint if exists market_group_buy_bookings_conversion_link_check;
alter table public.market_group_buy_bookings
  add constraint market_group_buy_bookings_conversion_link_check
  check (
    (status = 'converted'
      and checkout_group_id is not null
      and store_order_id is not null
      and converted_at is not null)
    or
    (status <> 'converted'
      and checkout_group_id is null
      and store_order_id is null
      and converted_at is null)
  );

create unique index if not exists market_group_buy_bookings_store_order_uidx
  on public.market_group_buy_bookings(store_order_id)
  where store_order_id is not null;
create unique index if not exists market_group_buy_bookings_checkout_group_uidx
  on public.market_group_buy_bookings(checkout_group_id)
  where checkout_group_id is not null;
create index if not exists market_group_buy_bookings_customer_status_idx
  on public.market_group_buy_bookings(customer_id,status,booked_at desc);

create or replace function private.convert_lokli_market_group_buy_booking(
  p_booking_id uuid,
  p_address_id uuid,
  p_customer_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_customer_id uuid := (select auth.uid());
  v_campaign_id uuid;
  v_campaign public.market_group_buy_campaigns%rowtype;
  v_booking public.market_group_buy_bookings%rowtype;
  v_address jsonb;
  v_store public.stores%rowtype;
  v_org_status text;
  v_item_count integer;
  v_valid_count integer;
  v_subtotal bigint := 0;
  v_discount bigint := 0;
  v_tax bigint := 0;
  v_grand_total bigint := 0;
  v_line_gross bigint;
  v_regular_gross bigint;
  v_line_tax bigint;
  v_order_id uuid;
  v_checkout_id uuid;
  v_order_number text;
  v_checkout_number text;
  v_item record;
begin
  if v_customer_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_booking_id is null or p_address_id is null then
    raise exception 'A booking and delivery address are required' using errcode = '22023';
  end if;
  if p_customer_note is not null and length(btrim(p_customer_note)) > 500 then
    raise exception 'Customer note must be 500 characters or fewer' using errcode = '22023';
  end if;

  -- Lock order is campaign then booking, matching the booking/cancellation RPCs.
  select b.campaign_id into v_campaign_id
  from public.market_group_buy_bookings b
  where b.id = p_booking_id and b.customer_id = v_customer_id;
  if v_campaign_id is null then
    raise exception 'Group booking not found' using errcode = 'P0002';
  end if;

  select * into v_campaign
  from public.market_group_buy_campaigns c
  where c.id = v_campaign_id
  for update;
  if not found then
    raise exception 'Group deal not found' using errcode = 'P0002';
  end if;

  if v_campaign.status = 'cancelled' then
    raise exception 'This group deal was cancelled by the mart' using errcode = '23514';
  end if;
  if v_campaign.starts_at > now() or v_campaign.ends_at > now() then
    raise exception 'You can place this group order after the deal closes' using errcode = '23514';
  end if;
  if v_campaign.status in ('active','scheduled') then
    update public.market_group_buy_campaigns
    set status = 'completed', completed_at = coalesce(completed_at, now()), updated_at = now()
    where id = v_campaign.id;
    v_campaign.status := 'completed';
  end if;
  if v_campaign.status <> 'completed' then
    raise exception 'This group deal is not ready for order conversion' using errcode = '23514';
  end if;

  select * into v_booking
  from public.market_group_buy_bookings b
  where b.id = p_booking_id and b.customer_id = v_customer_id
  for update;
  if not found then
    raise exception 'Group booking not found' using errcode = 'P0002';
  end if;

  if v_booking.status = 'converted' then
    return pg_catalog.jsonb_build_object(
      'booking_id', v_booking.id,
      'checkout_group_id', v_booking.checkout_group_id,
      'store_order_id', v_booking.store_order_id,
      'status', 'converted',
      'idempotent_replay', true
    );
  end if;
  if v_booking.status <> 'booked' then
    raise exception 'This booking is no longer active' using errcode = '23514';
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

  select * into v_store
  from public.stores s
  where s.id = v_campaign.store_id and s.status = 'active';
  if not found then
    raise exception 'The mart is not currently accepting online orders' using errcode = '23514';
  end if;
  select o.status into v_org_status
  from public.organizations o
  where o.id = v_store.organization_id and o.organization_type = 'retailer';
  if v_org_status is distinct from 'active' then
    raise exception 'The mart account is not active' using errcode = '23514';
  end if;

  select count(*)::integer into v_item_count
  from public.market_group_buy_booking_items bi
  where bi.booking_id = v_booking.id;
  if v_item_count = 0 then
    raise exception 'This booking has no products to order' using errcode = '23514';
  end if;

  select count(*)::integer into v_valid_count
  from public.market_group_buy_booking_items bi
  join public.market_group_buy_items ci
    on ci.id = bi.campaign_item_id and ci.campaign_id = v_campaign.id
  join public.product_skus sku on sku.id = bi.sku_id and sku.status = 'active'
  join public.products p on p.id = sku.product_id and p.status = 'active'
  join public.store_product_offers o
    on o.store_id = v_campaign.store_id and o.sku_id = bi.sku_id
   and o.status = 'published' and o.available_for_sale
  join public.retailer_assortments ra
    on ra.retailer_organization_id = v_store.organization_id
   and ra.sku_id = bi.sku_id and ra.status in ('selected','active')
  where bi.booking_id = v_booking.id
    and bi.quantity > 0
    and bi.deal_price_paise <= bi.regular_price_paise
    and (
      (ci.selection_type = 'product' and ci.sku_id = bi.sku_id)
      or
      (ci.selection_type = 'category' and p.category_id = ci.category_id)
    );
  if v_valid_count <> v_item_count then
    raise exception 'One or more booked products are no longer available from this mart. Contact the mart before placing the order.' using errcode = '23514';
  end if;

  for v_item in
    select
      bi.id as booking_item_id,
      bi.sku_id,
      bi.quantity,
      bi.regular_price_paise,
      bi.deal_price_paise,
      o.id as offer_id,
      p.title,
      p.brand_name,
      sku.sku_code,
      sku.barcode,
      sku.pack_size_label,
      sku.quantity_unit,
      sku.gst_rate
    from public.market_group_buy_booking_items bi
    join public.market_group_buy_items ci
      on ci.id = bi.campaign_item_id and ci.campaign_id = v_campaign.id
    join public.product_skus sku on sku.id = bi.sku_id
    join public.products p on p.id = sku.product_id
    join public.store_product_offers o
      on o.store_id = v_campaign.store_id and o.sku_id = bi.sku_id
     and o.status = 'published' and o.available_for_sale
    join public.retailer_assortments ra
      on ra.retailer_organization_id = v_store.organization_id
     and ra.sku_id = bi.sku_id and ra.status in ('selected','active')
    where bi.booking_id = v_booking.id
    order by bi.id
    for update of bi
  loop
    v_line_gross := pg_catalog.round(v_item.deal_price_paise * v_item.quantity)::bigint;
    v_regular_gross := pg_catalog.round(v_item.regular_price_paise * v_item.quantity)::bigint;
    v_line_tax := case when v_item.gst_rate > 0
      then pg_catalog.round(v_line_gross - (v_line_gross / (1 + v_item.gst_rate / 100)))::bigint
      else 0 end;
    v_subtotal := v_subtotal + v_regular_gross;
    v_discount := v_discount + (v_regular_gross - v_line_gross);
    v_tax := v_tax + v_line_tax;
    v_grand_total := v_grand_total + v_line_gross;
  end loop;

  v_checkout_number := 'LK' || pg_catalog.to_char(now(), 'YYMMDD')
    || pg_catalog.upper(pg_catalog.substr(pg_catalog.replace(gen_random_uuid()::text, '-', ''), 1, 8));
  insert into public.checkout_groups (
    customer_id, checkout_number, status, payment_status, payment_method, checkout_request_id,
    item_subtotal_paise, discount_total_paise, delivery_total_paise, tax_total_paise, grand_total_paise
  ) values (
    v_customer_id, v_checkout_number, 'placed', 'cod_due', 'cod', gen_random_uuid(),
    v_subtotal, v_discount, 0, v_tax, v_grand_total
  ) returning id into v_checkout_id;

  v_order_number := 'LS' || pg_catalog.to_char(now(), 'YYMMDD')
    || pg_catalog.upper(pg_catalog.substr(pg_catalog.replace(gen_random_uuid()::text, '-', ''), 1, 8));
  insert into public.store_orders (
    checkout_group_id, store_id, organization_id, customer_id, order_number,
    status, payment_status, item_subtotal_paise, discount_total_paise,
    delivery_fee_paise, tax_total_paise, grand_total_paise, delivery_address_snapshot, customer_note
  ) values (
    v_checkout_id, v_store.id, v_store.organization_id, v_customer_id, v_order_number,
    'placed', 'cod_due', v_subtotal, v_discount, 0, v_tax, v_grand_total,
    v_address, nullif(btrim(p_customer_note), '')
  ) returning id into v_order_id;

  for v_item in
    select
      bi.sku_id,
      bi.quantity,
      bi.regular_price_paise,
      bi.deal_price_paise,
      o.id as offer_id,
      p.title,
      p.brand_name,
      sku.sku_code,
      sku.barcode,
      sku.pack_size_label,
      sku.quantity_unit,
      sku.gst_rate
    from public.market_group_buy_booking_items bi
    join public.market_group_buy_items ci
      on ci.id = bi.campaign_item_id and ci.campaign_id = v_campaign.id
    join public.product_skus sku on sku.id = bi.sku_id
    join public.products p on p.id = sku.product_id
    join public.store_product_offers o
      on o.store_id = v_campaign.store_id and o.sku_id = bi.sku_id
     and o.status = 'published' and o.available_for_sale
    join public.retailer_assortments ra
      on ra.retailer_organization_id = v_store.organization_id
     and ra.sku_id = bi.sku_id and ra.status in ('selected','active')
    where bi.booking_id = v_booking.id
    order by bi.id
  loop
    v_line_gross := pg_catalog.round(v_item.deal_price_paise * v_item.quantity)::bigint;
    v_line_tax := case when v_item.gst_rate > 0
      then pg_catalog.round(v_line_gross - (v_line_gross / (1 + v_item.gst_rate / 100)))::bigint
      else 0 end;
    insert into public.store_order_items (
      store_order_id, store_id, offer_id, sku_id, product_title_snapshot,
      brand_name_snapshot, sku_code_snapshot, barcode_snapshot, pack_size_snapshot,
      quantity_unit_snapshot, gst_rate_snapshot, quantity, unit_price_paise,
      discount_paise, tax_paise, line_total_paise
    ) values (
      v_order_id, v_store.id, v_item.offer_id, v_item.sku_id, v_item.title,
      v_item.brand_name, v_item.sku_code, v_item.barcode, v_item.pack_size_label,
      v_item.quantity_unit, v_item.gst_rate, v_item.quantity, v_item.regular_price_paise,
      pg_catalog.round((v_item.regular_price_paise - v_item.deal_price_paise) * v_item.quantity)::bigint,
      v_line_tax, v_line_gross
    );
  end loop;

  insert into public.store_order_events(
    store_order_id, store_id, event_type, previous_status, new_status, note, metadata, created_by
  ) values (
    v_order_id, v_store.id, 'placed', null, 'placed',
    'Created from completed Lokli Group Buying booking',
    pg_catalog.jsonb_build_object('group_buy_booking_id', v_booking.id, 'checkout_group_id', v_checkout_id),
    v_customer_id
  );

  update public.market_group_buy_bookings
  set status = 'converted',
      checkout_group_id = v_checkout_id,
      store_order_id = v_order_id,
      converted_at = now()
  where id = v_booking.id and customer_id = v_customer_id and status = 'booked';

  if not found then
    raise exception 'Booking changed before the order could be completed' using errcode = '40001';
  end if;

  return pg_catalog.jsonb_build_object(
    'booking_id', v_booking.id,
    'checkout_group_id', v_checkout_id,
    'checkout_number', v_checkout_number,
    'store_order_id', v_order_id,
    'order_number', v_order_number,
    'store_id', v_store.id,
    'status', 'placed',
    'payment_method', 'cod',
    'payment_status', 'cod_due',
    'item_subtotal_paise', v_subtotal,
    'discount_total_paise', v_discount,
    'tax_total_paise', v_tax,
    'grand_total_paise', v_grand_total,
    'stock_reserved', false,
    'idempotent_replay', false
  );
end;
$function$;

create or replace function public.convert_lokli_market_group_buy_booking(
  p_booking_id uuid,
  p_address_id uuid,
  p_customer_note text default null
)
returns jsonb
language sql
security invoker
set search_path = ''
as $function$
  select private.convert_lokli_market_group_buy_booking($1,$2,$3);
$function$;

revoke all on function private.convert_lokli_market_group_buy_booking(uuid,uuid,text) from public, anon;
grant execute on function private.convert_lokli_market_group_buy_booking(uuid,uuid,text) to authenticated;
revoke all on function public.convert_lokli_market_group_buy_booking(uuid,uuid,text) from public, anon;
grant execute on function public.convert_lokli_market_group_buy_booking(uuid,uuid,text) to authenticated;

create or replace function private.cancel_lokli_market_group_buy_booking(
  p_booking_id uuid,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_customer_id uuid := (select auth.uid());
  v_campaign_id uuid;
  v_booking public.market_group_buy_bookings%rowtype;
begin
  if v_customer_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_booking_id is null or (p_reason is not null and length(btrim(p_reason)) > 300) then
    raise exception 'Invalid cancellation request' using errcode = '22023';
  end if;
  select b.campaign_id into v_campaign_id
  from public.market_group_buy_bookings b
  where b.id = p_booking_id and b.customer_id = v_customer_id;
  if v_campaign_id is null then
    raise exception 'Group booking not found' using errcode = 'P0002';
  end if;
  perform 1 from public.market_group_buy_campaigns c where c.id = v_campaign_id for update;
  select * into v_booking
  from public.market_group_buy_bookings b
  where b.id = p_booking_id and b.customer_id = v_customer_id
  for update;
  if not found then
    raise exception 'Group booking not found' using errcode = 'P0002';
  end if;
  if v_booking.status = 'converted' then
    raise exception 'This booking is already an order. Use the order cancellation workflow.' using errcode = '23514';
  end if;
  if v_booking.status = 'cancelled' then
    return pg_catalog.jsonb_build_object('booking_id',v_booking.id,'status','cancelled','idempotent_replay',true);
  end if;
  update public.market_group_buy_bookings
  set status='cancelled',cancelled_at=now()
  where id=v_booking.id and customer_id=v_customer_id and status='booked';
  return pg_catalog.jsonb_build_object('booking_id',v_booking.id,'status','cancelled','idempotent_replay',false);
end;
$function$;

create or replace function public.cancel_lokli_market_group_buy_booking(
  p_booking_id uuid,
  p_reason text default null
)
returns jsonb
language sql
security invoker
set search_path = ''
as $function$
  select private.cancel_lokli_market_group_buy_booking($1,$2);
$function$;

revoke all on function private.cancel_lokli_market_group_buy_booking(uuid,text) from public, anon;
grant execute on function private.cancel_lokli_market_group_buy_booking(uuid,text) to authenticated;
revoke all on function public.cancel_lokli_market_group_buy_booking(uuid,text) from public, anon;
grant execute on function public.cancel_lokli_market_group_buy_booking(uuid,text) to authenticated;

comment on function public.convert_lokli_market_group_buy_booking(uuid,uuid,text) is
'Converts one completed customer group-buy booking into one COD checkout group and one store order using saved deal-price snapshots. Idempotent by booking; no stock reservation occurs until the retailer accepts the order.';
comment on function public.cancel_lokli_market_group_buy_booking(uuid,text) is
'Cancels a customer group-buy booking before conversion. Converted bookings must use the existing customer order cancellation workflow.';
