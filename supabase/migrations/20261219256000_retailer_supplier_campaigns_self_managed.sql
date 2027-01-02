-- Retailer and supplier campaigns are owned by their workspaces.
-- Admin oversight is read-only; there is no Admin approval gate or Admin-imposed booking cap.
create or replace function private.create_lokli_market_group_buy_campaign(
 p_store_id uuid,p_title text,p_description text,p_starts_at timestamptz,p_ends_at timestamptz,p_items jsonb
) returns uuid language plpgsql security definer set search_path=''
as $function$
declare v_campaign_id uuid; v_item jsonb; v_sku uuid; v_category uuid; v_type text;
begin
 if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if not private.has_store_permission(p_store_id,'offers.manage') then raise exception 'Store offer permission required' using errcode='42501'; end if;
 if p_title is null or char_length(btrim(p_title)) not between 3 and 160 or p_ends_at<=coalesce(p_starts_at,now()) or coalesce(jsonb_typeof(p_items),'')<>'array' or jsonb_array_length(p_items)=0 then
  raise exception 'Valid campaign title, dates and at least one product/category are required' using errcode='22023';
 end if;
 insert into public.market_group_buy_campaigns(store_id,title,description,starts_at,ends_at,status,created_by)
 values(p_store_id,btrim(p_title),nullif(btrim(p_description),''),coalesce(p_starts_at,now()),p_ends_at,case when coalesce(p_starts_at,now())>now() then 'scheduled' else 'active' end,auth.uid()) returning id into v_campaign_id;
 for v_item in select value from jsonb_array_elements(p_items) loop
  v_type:=v_item->>'selection_type'; v_sku:=nullif(v_item->>'sku_id','')::uuid; v_category:=nullif(v_item->>'category_id','')::uuid;
  if v_type='product' then
   if v_sku is null or v_category is not null or not exists(select 1 from public.store_product_offers o join public.product_skus s on s.id=o.sku_id where o.store_id=p_store_id and o.sku_id=v_sku and o.status='published' and o.available_for_sale and s.status='active') then raise exception 'Product must be an active published offer in this store'; end if;
  elsif v_type='category' then
   if v_category is null or v_sku is not null or not exists(select 1 from public.product_categories c where c.id=v_category and c.is_active) then raise exception 'Select a valid active product category'; end if;
  else raise exception 'Selection type must be product or category'; end if;
  insert into public.market_group_buy_items(campaign_id,selection_type,sku_id,category_id,discount_percent,max_quantity_per_customer,max_total_quantity)
  values(v_campaign_id,v_type,v_sku,v_category,(v_item->>'discount_percent')::numeric,(v_item->>'max_quantity_per_customer')::numeric,nullif(v_item->>'max_total_quantity','')::numeric);
 end loop;
 return v_campaign_id;
end;
$function$;

create or replace function private.create_lokli_supplier_group_buy_campaign(
 p_supplier_organization_id uuid,p_title text,p_description text,p_starts_at timestamptz,p_ends_at timestamptz,p_items jsonb
) returns uuid language plpgsql security definer set search_path=''
as $function$
declare v_campaign_id uuid; v_item jsonb; v_sku uuid; v_supplier_name text;
begin
 if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if not private.is_lokli_org_member(p_supplier_organization_id,'supplier') then raise exception 'Active supplier organization membership required' using errcode='42501'; end if;
 if p_title is null or char_length(btrim(p_title)) not between 3 and 160 or p_ends_at<=coalesce(p_starts_at,now()) or coalesce(jsonb_typeof(p_items),'')<>'array' or jsonb_array_length(p_items)=0 then raise exception 'Valid campaign title, dates and at least one SKU are required'; end if;
 select name into v_supplier_name from public.organizations where id=p_supplier_organization_id and organization_type='supplier' and status='active';
 if v_supplier_name is null then raise exception 'Active supplier organisation not found'; end if;
 insert into public.supplier_group_buy_campaigns(supplier_organization_id,supplier_name,title,description,starts_at,ends_at,status,created_by)
 values(p_supplier_organization_id,v_supplier_name,btrim(p_title),nullif(btrim(p_description),''),coalesce(p_starts_at,now()),p_ends_at,case when coalesce(p_starts_at,now())>now() then 'scheduled' else 'active' end,auth.uid()) returning id into v_campaign_id;
 for v_item in select value from jsonb_array_elements(p_items) loop
  v_sku:=(v_item->>'sku_id')::uuid;
  if not exists(select 1 from public.product_skus s join public.products p on p.id=s.product_id where s.id=v_sku and s.status='active' and p.status='active') then raise exception 'Supplier campaign SKU must be active in Lokli catalogue'; end if;
  insert into public.supplier_group_buy_items(campaign_id,sku_id,unit_price_paise,minimum_order_quantity,max_quantity_per_mart)
  values(v_campaign_id,v_sku,(v_item->>'unit_price_paise')::bigint,coalesce((v_item->>'minimum_order_quantity')::numeric,1),nullif(v_item->>'max_quantity_per_mart','')::numeric);
 end loop;
 return v_campaign_id;
end;
$function$;

drop trigger if exists enforce_company_admin_retailer_group_buy_controls on public.market_group_buy_booking_items;
drop trigger if exists enforce_company_admin_supplier_group_buy_controls on public.supplier_group_buy_booking_items;

update public.market_group_buy_campaigns set status=case when starts_at>now() then 'scheduled' else 'active' end where status='draft' and ends_at>now();
update public.supplier_group_buy_campaigns set status=case when starts_at>now() then 'scheduled' else 'active' end where status='draft' and ends_at>now();
delete from private.company_admin_promotion_reviews where review_status='pending';
