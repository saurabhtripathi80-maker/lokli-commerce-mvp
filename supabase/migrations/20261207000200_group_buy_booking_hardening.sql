-- Harden booking upserts and allow a retailer to explicitly choose which organisation books.
create or replace function private.book_lokli_market_group_buy(p_campaign_id uuid,p_items jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_campaign public.market_group_buy_campaigns%rowtype;
  v_line jsonb; v_item public.market_group_buy_items%rowtype; v_sku uuid;
  v_qty numeric(12,3); v_existing numeric(12,3); v_total numeric(14,3);
  v_regular bigint; v_deal bigint; v_booking_id uuid; v_count integer := 0;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if coalesce(jsonb_typeof(p_items),'') <> 'array' or jsonb_array_length(p_items)=0 then raise exception 'Choose at least one product' using errcode='22023'; end if;
  select * into v_campaign from public.market_group_buy_campaigns where id=p_campaign_id for update;
  if not found or v_campaign.status not in ('active','scheduled') or v_campaign.starts_at>now() or v_campaign.ends_at<=now() then
    raise exception 'This group deal is not open for booking' using errcode='22023';
  end if;
  insert into public.market_group_buy_bookings(campaign_id,customer_id)
  values(p_campaign_id,auth.uid()) on conflict(campaign_id,customer_id) do nothing;
  select id into v_booking_id from public.market_group_buy_bookings where campaign_id=p_campaign_id and customer_id=auth.uid() and status='booked' for update;
  if v_booking_id is null then raise exception 'Booking is not active'; end if;
  for v_line in select value from jsonb_array_elements(p_items) loop
    select * into v_item from public.market_group_buy_items where id=(v_line->>'campaign_item_id')::uuid and campaign_id=p_campaign_id for update;
    if not found then raise exception 'Campaign item not found'; end if;
    v_sku := (v_line->>'sku_id')::uuid; v_qty := (v_line->>'quantity')::numeric;
    if v_qty is null or v_qty<=0 then raise exception 'Quantity must be positive'; end if;
    if v_item.selection_type='product' and v_item.sku_id<>v_sku then raise exception 'Selected SKU does not match this deal'; end if;
    if v_item.selection_type='category' and not exists(select 1 from public.product_skus s join public.products p on p.id=s.product_id where s.id=v_sku and p.category_id=v_item.category_id and s.status='active' and p.status='active') then
      raise exception 'Selected product is outside this campaign category'; end if;
    select selling_price_paise into v_regular from public.store_product_offers
      where store_id=v_campaign.store_id and sku_id=v_sku and status='published' and available_for_sale;
    if v_regular is null then raise exception 'This product is no longer offered by the store'; end if;
    v_deal := round(v_regular * (1 - v_item.discount_percent/100.0))::bigint;
    select coalesce(sum(quantity),0) into v_existing from public.market_group_buy_booking_items
      where booking_id=v_booking_id and campaign_item_id=v_item.id and sku_id=v_sku;
    if v_existing+v_qty > v_item.max_quantity_per_customer then raise exception 'Per-customer quantity limit exceeded'; end if;
    if v_item.max_total_quantity is not null then
      select coalesce(sum(bi.quantity),0) into v_total from public.market_group_buy_booking_items bi
        join public.market_group_buy_bookings b on b.id=bi.booking_id
        where bi.campaign_item_id=v_item.id and b.status='booked';
      if v_total+v_qty > v_item.max_total_quantity then raise exception 'This deal quantity is fully booked'; end if;
    end if;
    insert into public.market_group_buy_booking_items(booking_id,campaign_item_id,sku_id,quantity,regular_price_paise,deal_price_paise)
    values(v_booking_id,v_item.id,v_sku,v_qty,v_regular,v_deal)
    on conflict(booking_id,campaign_item_id,sku_id) do update set quantity=public.market_group_buy_booking_items.quantity+excluded.quantity;
    v_count := v_count+1;
  end loop;
  return jsonb_build_object('booking_id',v_booking_id,'campaign_id',p_campaign_id,'lines_added',v_count,'status','booked','payment_required',false);
end;
$$;

drop function if exists public.book_lokli_supplier_group_buy(uuid,jsonb);
drop function if exists private.book_lokli_supplier_group_buy(uuid,jsonb);
create or replace function private.book_lokli_supplier_group_buy(p_campaign_id uuid,p_retailer_organization_id uuid,p_items jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_campaign public.supplier_group_buy_campaigns%rowtype;
  v_line jsonb; v_item public.supplier_group_buy_items%rowtype; v_qty numeric(12,3);
  v_existing numeric(12,3); v_booking_id uuid; v_count integer:=0;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if not private.is_lokli_org_member(p_retailer_organization_id,'retailer') then raise exception 'Active retailer organisation membership required' using errcode='42501'; end if;
  if coalesce(jsonb_typeof(p_items),'') <> 'array' or jsonb_array_length(p_items)=0 then raise exception 'Choose at least one supplier product'; end if;
  select * into v_campaign from public.supplier_group_buy_campaigns where id=p_campaign_id for update;
  if not found or v_campaign.status not in ('active','scheduled') or v_campaign.starts_at>now() or v_campaign.ends_at<=now() then
    raise exception 'Supplier buying offer is not open'; end if;
  insert into public.supplier_group_buy_bookings(campaign_id,retailer_organization_id,booked_by)
    values(p_campaign_id,p_retailer_organization_id,auth.uid()) on conflict(campaign_id,retailer_organization_id) do nothing;
  select id into v_booking_id from public.supplier_group_buy_bookings
    where campaign_id=p_campaign_id and retailer_organization_id=p_retailer_organization_id and status='booked' for update;
  if v_booking_id is null then raise exception 'Booking is not active'; end if;
  for v_line in select value from jsonb_array_elements(p_items) loop
    select * into v_item from public.supplier_group_buy_items where id=(v_line->>'campaign_item_id')::uuid and campaign_id=p_campaign_id for update;
    if not found then raise exception 'Supplier campaign item not found'; end if;
    v_qty := (v_line->>'quantity')::numeric;
    if v_qty is null or v_qty<=0 then raise exception 'Quantity must be positive'; end if;
    select coalesce(sum(quantity),0) into v_existing from public.supplier_group_buy_booking_items
      where booking_id=v_booking_id and campaign_item_id=v_item.id;
    if v_existing+v_qty < v_item.minimum_order_quantity then raise exception 'Minimum order quantity for this SKU is not met'; end if;
    if v_item.max_quantity_per_mart is not null and v_existing+v_qty>v_item.max_quantity_per_mart then raise exception 'Per-mart quantity limit exceeded'; end if;
    insert into public.supplier_group_buy_booking_items(booking_id,campaign_item_id,sku_id,quantity,unit_price_paise)
      values(v_booking_id,v_item.id,v_item.sku_id,v_qty,v_item.unit_price_paise)
      on conflict(booking_id,campaign_item_id) do update set quantity=public.supplier_group_buy_booking_items.quantity+excluded.quantity;
    v_count:=v_count+1;
  end loop;
  return jsonb_build_object('booking_id',v_booking_id,'campaign_id',p_campaign_id,'retailer_organization_id',p_retailer_organization_id,'lines_added',v_count,'status','booked');
end;
$$;
create or replace function public.book_lokli_supplier_group_buy(uuid,uuid,jsonb)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.book_lokli_supplier_group_buy($1,$2,$3);
$$;
revoke all on function private.book_lokli_supplier_group_buy(uuid,uuid,jsonb) from public,anon;
grant execute on function private.book_lokli_supplier_group_buy(uuid,uuid,jsonb) to authenticated;
revoke all on function public.book_lokli_supplier_group_buy(uuid,uuid,jsonb) from public,anon;
grant execute on function public.book_lokli_supplier_group_buy(uuid,uuid,jsonb) to authenticated;

create or replace function public.get_lokli_supplier_group_buy_summary(p_campaign_id uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare v_supplier_org uuid; v_result jsonb;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
  select supplier_organization_id into v_supplier_org from public.supplier_group_buy_campaigns where id=p_campaign_id;
  if v_supplier_org is null or not private.is_lokli_org_member(v_supplier_org,'supplier') then
    raise exception 'Supplier campaign access denied' using errcode='42501';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'booking_id',b.id,'retailer_organization_id',b.retailer_organization_id,
    'retailer_name',o.name,'booked_at',b.booked_at,'status',b.status,
    'items',(select coalesce(jsonb_agg(jsonb_build_object('sku_id',bi.sku_id,'product_name',p.title,'quantity',bi.quantity,'unit_price_paise',bi.unit_price_paise)), '[]'::jsonb)
      from public.supplier_group_buy_booking_items bi
      join public.product_skus s on s.id=bi.sku_id join public.products p on p.id=s.product_id
      where bi.booking_id=b.id)
  ) order by b.booked_at), '[]'::jsonb) into v_result
  from public.supplier_group_buy_bookings b
  join public.organizations o on o.id=b.retailer_organization_id
  where b.campaign_id=p_campaign_id;
  return v_result;
end;
$$;
revoke all on function public.get_lokli_supplier_group_buy_summary(uuid) from public,anon;
grant execute on function public.get_lokli_supplier_group_buy_summary(uuid) to authenticated;
