-- Correct manufacturer multi-tier SKU resolution and enforce coherent quantity breaks.
create or replace function public.create_lokli_company_admin_manufacturer_price_list_tiers(
 p_manufacturer_organization_id uuid,
 p_name text,
 p_valid_from timestamptz,
 p_valid_until timestamptz,
 p_tiers jsonb
) returns uuid
language plpgsql security definer set search_path=''
as $function$
declare
 v_actor uuid:=auth.uid();
 v_list_id uuid;
 v_tier jsonb;
 v_sku_id uuid;
 v_listing_id uuid;
 v_retailer_id uuid;
 v_min_qty numeric;
 v_price bigint;
 v_discount numeric;
 v_count integer:=0;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 if not exists(select 1 from private.company_admin_grants g where g.user_id=v_actor and g.grant_status='active' and g.revoked_at is null and (g.staff_role='super_admin' or g.permissions @> array['platform.manage']::text[])) then
  raise exception 'Company Admin manufacturer management permission required' using errcode='42501';
 end if;
 if not exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=p_manufacturer_organization_id) then
  raise exception 'Manufacturer profile not found' using errcode='P0002';
 end if;
 if p_name is null or btrim(p_name)='' or char_length(btrim(p_name))>160 then raise exception 'A valid price list name is required' using errcode='22023'; end if;
 if p_valid_from is null or (p_valid_until is not null and p_valid_until<=p_valid_from) then raise exception 'Price list dates are invalid' using errcode='22023'; end if;
 if jsonb_typeof(p_tiers)<>'array' or jsonb_array_length(p_tiers)<1 or jsonb_array_length(p_tiers)>200 then raise exception 'Provide between 1 and 200 price tiers' using errcode='22023'; end if;
 insert into private.manufacturer_price_lists(manufacturer_organization_id,name,valid_from,valid_until,status,created_by)
 values(p_manufacturer_organization_id,btrim(p_name),p_valid_from,p_valid_until,'active',v_actor) returning id into v_list_id;
 for v_tier in select value from jsonb_array_elements(p_tiers) loop
  -- The Admin form sends the actual product SKU UUID. Resolve it to the
  -- manufacturer listing row required by the price-list foreign key.
  v_sku_id:=(v_tier->>'sku_id')::uuid;
  v_retailer_id:=nullif(v_tier->>'retailer_organization_id','')::uuid;
  v_min_qty:=(v_tier->>'minimum_quantity')::numeric;
  v_price:=(v_tier->>'unit_price_paise')::bigint;
  v_discount:=coalesce((v_tier->>'discount_percent')::numeric,0);
  if v_min_qty is null or v_min_qty<=0 or v_price is null or v_price<0 or v_discount<0 or v_discount>100 then raise exception 'Invalid quantity, price or discount in tier %',v_count+1 using errcode='22023'; end if;
  select mpl.id into v_listing_id
  from public.manufacturer_product_listings mpl
  where mpl.sku_id=v_sku_id
    and mpl.manufacturer_organization_id=p_manufacturer_organization_id
    and mpl.availability_status='active'
  limit 1;
  if v_listing_id is null then raise exception 'Tier % references an inactive, unrelated or unlisted manufacturer SKU',v_count+1 using errcode='23514'; end if;
  if v_retailer_id is not null and not exists(select 1 from public.organizations o where o.id=v_retailer_id and o.organization_type='retailer' and o.status='active') then raise exception 'Tier % retailer must be an active retailer organisation',v_count+1 using errcode='23514'; end if;
  if exists(
   select 1 from private.manufacturer_price_list_items prior
   where prior.price_list_id=v_list_id
     and prior.manufacturer_product_listing_id=v_listing_id
     and prior.retailer_organization_id is not distinct from v_retailer_id
     and (
       prior.minimum_quantity=v_min_qty
       or (prior.minimum_quantity<v_min_qty and prior.unit_price_paise<v_price)
       or (prior.minimum_quantity>v_min_qty and prior.unit_price_paise>v_price)
     )
  ) then
   raise exception 'Tier % duplicates a quantity break or increases unit price at a higher quantity',v_count+1 using errcode='23514';
  end if;
  insert into private.manufacturer_price_list_items(price_list_id,manufacturer_product_listing_id,retailer_organization_id,minimum_quantity,unit_price_paise,discount_percent)
  values(v_list_id,v_listing_id,v_retailer_id,v_min_qty,v_price,v_discount);
  v_count:=v_count+1;
 end loop;
 insert into private.company_admin_audit_events(actor_user_id,target_user_id,action,reason,before_state,after_state)
 values(v_actor,null,'company_admin.manufacturer_price_list_create','Manufacturer price list with quantity tiers created',null,jsonb_build_object('manufacturer_organization_id',p_manufacturer_organization_id,'price_list_id',v_list_id,'tier_count',v_count));
 return v_list_id;
end;
$function$;
revoke all on function public.create_lokli_company_admin_manufacturer_price_list_tiers(uuid,text,timestamptz,timestamptz,jsonb) from public,anon;
grant execute on function public.create_lokli_company_admin_manufacturer_price_list_tiers(uuid,text,timestamptz,timestamptz,jsonb) to authenticated;
