create or replace function public.get_lokli_marketplace_stores()
returns table(
  store_id uuid,store_name text,address text,area text,city text,delivery_radius_km numeric
)
language sql stable security definer set search_path = ''
as $$
  select s.id,s.name,
    nullif(concat_ws(', ',s.address_line1,s.address_line2,s.locality,s.city,s.state,s.postal_code),''),
    s.locality,s.city,s.delivery_radius_km
  from public.stores s
  join public.organizations o on o.id=s.organization_id
  where s.status='active' and o.status='active' and o.organization_type='retailer'
  order by s.city nulls last,s.name;
$$;

create or replace function public.get_lokli_marketplace_store_catalog(p_store_id uuid)
returns table(
  sku_id uuid,title text,brand text,category text,pack_size text,sku_code text,
  selling_price_paise bigint,mrp_paise bigint,available_quantity numeric
)
language sql stable security definer set search_path = ''
as $$
  select ps.id,p.title,p.brand_name,pc.name,ps.pack_size_label,ps.sku_code,
    spo.selling_price_paise,ps.mrp_paise,
    greatest(0,coalesce(si.on_hand_quantity,0)-coalesce(si.reserved_quantity,0))
  from public.store_product_offers spo
  join public.stores s on s.id=spo.store_id
  join public.organizations o on o.id=s.organization_id
  join public.product_skus ps on ps.id=spo.sku_id
  join public.products p on p.id=ps.product_id
  left join public.product_categories pc on pc.id=p.category_id
  left join public.store_inventory si on si.store_id=spo.store_id and si.sku_id=spo.sku_id
  where spo.store_id=p_store_id
    and spo.status='published' and spo.available_for_sale
    and s.status='active' and o.status='active' and o.organization_type='retailer'
    and ps.status='active' and p.status='active'
    and coalesce(si.on_hand_quantity,0)>coalesce(si.reserved_quantity,0)
  order by p.title,ps.pack_size_label;
$$;
revoke all on function public.get_lokli_marketplace_stores() from public;
revoke all on function public.get_lokli_marketplace_store_catalog(uuid) from public;
grant execute on function public.get_lokli_marketplace_stores() to anon,authenticated;
grant execute on function public.get_lokli_marketplace_store_catalog(uuid) to anon,authenticated;
