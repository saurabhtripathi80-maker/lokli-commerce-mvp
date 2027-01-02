-- Owner-managed edit and scheduling for retailer/supplier group-buy campaigns.
create or replace function public.update_lokli_market_group_buy_campaign(
 p_campaign_id uuid,p_title text,p_description text,p_starts_at timestamptz,p_ends_at timestamptz,p_items jsonb
) returns uuid language plpgsql security definer set search_path=''
as $function$
declare v_actor uuid:=auth.uid(); v_campaign public.market_group_buy_campaigns%rowtype; v_item jsonb; v_sku uuid; v_category uuid; v_type text; v_booking_count bigint;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='42501'; end if;
 select * into v_campaign from public.market_group_buy_campaigns where id=p_campaign_id for update;
 if not found then raise exception 'Campaign not found' using errcode='P0002'; end if;
 if not private.has_store_permission(v_campaign.store_id,'offers.manage') then raise exception 'Store offer permission required' using errcode='42501'; end if;
 if v_campaign.status in ('completed','cancelled') or v_campaign.ends_at<=now() then raise exception 'Completed campaigns cannot be edited'; end if;
 if p_title is null or char_length(btrim(p_title)) not between 3 and 160 or p_starts_at is null or p_ends_at<=p_starts_at or p_ends_at<=now() or coalesce(jsonb_typeof(p_items),'')<>'array' or jsonb_array_length(p_items)=0 then raise exception 'Valid title, future schedule and at least one item are required'; end if;
 select count(*) into v_booking_count from public.market_group_buy_bookings where campaign_id=p_campaign_id;
 update public.market_group_buy_campaigns set title=btrim(p_title),description=nullif(btrim(p_description),''),starts_at=p_starts_at,ends_at=p_ends_at,status=case when status='paused' then 'paused' when p_starts_at>now() then 'scheduled' else 'active' end,updated_at=now() where id=p_campaign_id;
 if v_booking_count=0 then
  delete from public.market_group_buy_items where campaign_id=p_campaign_id;
  for v_item in select value from jsonb_array_elements(p_items) loop
   v_type:=v_item->>'selection_type';v_sku:=nullif(v_item->>'sku_id','')::uuid;v_category:=nullif(v_item->>'category_id','')::uuid;
   if v_type='product' then
    if v_sku is null or v_category is not null or not exists(select 1 from public.store_product_offers o join public.product_skus s on s.id=o.sku_id where o.store_id=v_campaign.store_id and o.sku_id=v_sku and o.status='published' and o.available_for_sale and s.status='active') then raise exception 'Product must be an active published offer in this store'; end if;
   elsif v_type='category' then
    if v_category is null or v_sku is not null or not exists(select 1 from public.product_categories c where c.id=v_category and c.is_active) then raise exception 'Select a valid active category'; end if;
   else raise exception 'Selection type must be product or category'; end if;
   insert into public.market_group_buy_items(campaign_id,selection_type,sku_id,category_id,discount_percent,max_quantity_per_customer,max_total_quantity)
   values(p_campaign_id,v_type,v_sku,v_category,(v_item->>'discount_percent')::numeric,(v_item->>'max_quantity_per_customer')::numeric,nullif(v_item->>'max_total_quantity','')::numeric);
  end loop;
 end if;
 return p_campaign_id;
end;
$function$;
revoke all on function public.update_lokli_market_group_buy_campaign(uuid,text,text,timestamp with time zone,timestamp with time zone,jsonb) from public,anon;
grant execute on function public.update_lokli_market_group_buy_campaign(uuid,text,text,timestamp with time zone,timestamp with time zone,jsonb) to authenticated;

create or replace function public.update_lokli_supplier_group_buy_campaign(
 p_campaign_id uuid,p_title text,p_description text,p_starts_at timestamptz,p_ends_at timestamptz,p_items jsonb
) returns uuid language plpgsql security definer set search_path=''
as $function$
declare v_actor uuid:=auth.uid();v_campaign public.supplier_group_buy_campaigns%rowtype;v_item jsonb;v_sku uuid;v_booking_count bigint;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='42501'; end if;
 select * into v_campaign from public.supplier_group_buy_campaigns where id=p_campaign_id for update;
 if not found then raise exception 'Campaign not found' using errcode='P0002'; end if;
 if not private.is_lokli_org_member(v_campaign.supplier_organization_id,'supplier') then raise exception 'Active supplier organisation membership required' using errcode='42501'; end if;
 if v_campaign.status in ('completed','cancelled') or v_campaign.ends_at<=now() then raise exception 'Completed campaigns cannot be edited'; end if;
 if p_title is null or char_length(btrim(p_title)) not between 3 and 160 or p_starts_at is null or p_ends_at<=p_starts_at or p_ends_at<=now() or coalesce(jsonb_typeof(p_items),'')<>'array' or jsonb_array_length(p_items)=0 then raise exception 'Valid title, future schedule and at least one SKU are required'; end if;
 select count(*) into v_booking_count from public.supplier_group_buy_bookings where campaign_id=p_campaign_id;
 update public.supplier_group_buy_campaigns set title=btrim(p_title),description=nullif(btrim(p_description),''),starts_at=p_starts_at,ends_at=p_ends_at,status=case when status='paused' then 'paused' when p_starts_at>now() then 'scheduled' else 'active' end,updated_at=now() where id=p_campaign_id;
 if v_booking_count=0 then
  delete from public.supplier_group_buy_items where campaign_id=p_campaign_id;
  for v_item in select value from jsonb_array_elements(p_items) loop
   v_sku:=(v_item->>'sku_id')::uuid;
   if not exists(select 1 from public.product_skus s join public.products p on p.id=s.product_id where s.id=v_sku and s.status='active' and p.status='active') then raise exception 'Supplier campaign SKU must be active in Lokli catalogue'; end if;
   insert into public.supplier_group_buy_items(campaign_id,sku_id,unit_price_paise,minimum_order_quantity,max_quantity_per_mart)
   values(p_campaign_id,v_sku,(v_item->>'unit_price_paise')::bigint,coalesce((v_item->>'minimum_order_quantity')::numeric,1),nullif(v_item->>'max_quantity_per_mart','')::numeric);
  end loop;
 end if;
 return p_campaign_id;
end;
$function$;
revoke all on function public.update_lokli_supplier_group_buy_campaign(uuid,text,text,timestamp with time zone,timestamp with time zone,jsonb) from public,anon;
grant execute on function public.update_lokli_supplier_group_buy_campaign(uuid,text,text,timestamp with time zone,timestamp with time zone,jsonb) to authenticated;
