alter table public.supplier_group_buy_campaigns add column supplier_name text;
update public.supplier_group_buy_campaigns c set supplier_name=o.name from public.organizations o where o.id=c.supplier_organization_id;
alter table public.supplier_group_buy_campaigns alter column supplier_name set not null;

create or replace function private.create_lokli_supplier_group_buy_campaign(
  p_supplier_organization_id uuid,p_title text,p_description text,p_starts_at timestamptz,p_ends_at timestamptz,p_items jsonb
) returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_campaign_id uuid; v_item jsonb; v_sku uuid; v_supplier_name text;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if not private.is_lokli_org_member(p_supplier_organization_id,'supplier') then raise exception 'Active supplier organization membership required' using errcode='42501'; end if;
  if p_ends_at<=coalesce(p_starts_at,now()) or coalesce(jsonb_typeof(p_items),'')<>'array' or jsonb_array_length(p_items)=0 then raise exception 'Valid campaign dates and at least one SKU are required'; end if;
  select name into v_supplier_name from public.organizations where id=p_supplier_organization_id and organization_type='supplier' and status='active';
  if v_supplier_name is null then raise exception 'Active supplier organisation not found'; end if;
  insert into public.supplier_group_buy_campaigns(supplier_organization_id,supplier_name,title,description,starts_at,ends_at,status,created_by)
  values(p_supplier_organization_id,v_supplier_name,btrim(p_title),nullif(btrim(p_description),''),coalesce(p_starts_at,now()),p_ends_at,
    case when coalesce(p_starts_at,now())<=now() then 'active' else 'scheduled' end,auth.uid()) returning id into v_campaign_id;
  for v_item in select value from jsonb_array_elements(p_items) loop
    v_sku := (v_item->>'sku_id')::uuid;
    if not exists(select 1 from public.product_skus s join public.products p on p.id=s.product_id where s.id=v_sku and s.status='active' and p.status='active') then
      raise exception 'Supplier campaign SKU must be active in Lokli catalogue'; end if;
    insert into public.supplier_group_buy_items(campaign_id,sku_id,unit_price_paise,minimum_order_quantity,max_quantity_per_mart)
    values(v_campaign_id,v_sku,(v_item->>'unit_price_paise')::bigint,coalesce((v_item->>'minimum_order_quantity')::numeric,1),nullif(v_item->>'max_quantity_per_mart','')::numeric);
  end loop;
  return v_campaign_id;
end;
$$;

create or replace function private.get_lokli_market_group_buy_summary(p_campaign_id uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare v_store_id uuid; v_result jsonb;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
  select store_id into v_store_id from public.market_group_buy_campaigns where id=p_campaign_id;
  if v_store_id is null or not private.has_store_permission(v_store_id,'offers.manage') then
    raise exception 'Store campaign access denied' using errcode='42501';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'booking_id',b.id,'customer_id',b.customer_id,'customer_name',coalesce(p.full_name,'Lokli customer'),
    'booked_at',b.booked_at,'status',b.status,
    'items',(select coalesce(jsonb_agg(jsonb_build_object(
      'sku_id',bi.sku_id,'product_name',pr.title,'quantity',bi.quantity,
      'regular_price_paise',bi.regular_price_paise,'deal_price_paise',bi.deal_price_paise
    )), '[]'::jsonb) from public.market_group_buy_booking_items bi
      join public.product_skus s on s.id=bi.sku_id join public.products pr on pr.id=s.product_id
      where bi.booking_id=b.id)
  ) order by b.booked_at), '[]'::jsonb) into v_result
  from public.market_group_buy_bookings b
  left join public.profiles p on p.id=b.customer_id
  where b.campaign_id=p_campaign_id;
  return v_result;
end;
$$;
create or replace function public.get_lokli_market_group_buy_summary(uuid)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.get_lokli_market_group_buy_summary($1);
$$;
revoke all on function private.get_lokli_market_group_buy_summary(uuid) from public,anon;
grant execute on function private.get_lokli_market_group_buy_summary(uuid) to authenticated;
revoke all on function public.get_lokli_market_group_buy_summary(uuid) from public,anon;
grant execute on function public.get_lokli_market_group_buy_summary(uuid) to authenticated;
