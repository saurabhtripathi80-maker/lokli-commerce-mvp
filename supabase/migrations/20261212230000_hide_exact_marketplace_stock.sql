-- Public marketplace discovery should expose availability, not exact inventory counts.
-- The authenticated cart RPC remains the source of truth and validates quantity at write time.
drop function if exists public.get_lokli_marketplace_store_catalog_v2(uuid);

create function public.get_lokli_marketplace_store_catalog_v2(p_store_id uuid)
returns table(
  sku_id uuid,
  title text,
  brand text,
  category text,
  pack_size text,
  sku_code text,
  selling_price_paise bigint,
  mrp_paise bigint,
  image_path text,
  offer_created_at timestamptz
)
language sql
stable
security definer
set search_path to ''
as $function$
  select
    ps.id,
    p.title,
    p.brand_name,
    pc.name,
    ps.pack_size_label,
    ps.sku_code,
    spo.selling_price_paise,
    ps.mrp_paise,
    p.image_path,
    spo.created_at
  from public.store_product_offers spo
  join public.stores s on s.id = spo.store_id
  join public.organizations o on o.id = s.organization_id
  join public.product_skus ps on ps.id = spo.sku_id
  join public.products p on p.id = ps.product_id
  left join public.product_categories pc on pc.id = p.category_id
  left join public.store_inventory si
    on si.store_id = spo.store_id and si.sku_id = spo.sku_id
  where spo.store_id = p_store_id
    and spo.status = 'published'
    and spo.available_for_sale
    and s.status = 'active'
    and o.status = 'active'
    and o.organization_type = 'retailer'
    and ps.status = 'active'
    and p.status = 'active'
    and coalesce(si.on_hand_quantity, 0) > coalesce(si.reserved_quantity, 0)
  order by spo.created_at desc, p.title, ps.pack_size_label;
$function$;

-- The legacy v1 RPC returns exact available_quantity and has no remaining
-- direct customer-client or server-side caller in this branch. Retire it for
-- both anonymous and authenticated API roles; customer cart writes continue
-- through the authoritative add_lokli_cart_item RPC.
revoke execute on function public.get_lokli_marketplace_store_catalog(uuid) from public, anon, authenticated;

revoke all on function public.get_lokli_marketplace_store_catalog_v2(uuid) from public, anon, authenticated;
grant execute on function public.get_lokli_marketplace_store_catalog_v2(uuid) to anon, authenticated;
