-- Public customer catalogue/search RPCs must expose only active, published, in-stock retailer offers.
-- Draft-store setup remains available through the authenticated retailer setup RPC.
create or replace function public.get_lokli_customer_all_retailer_products_v1()
returns table(
  store_id uuid, store_name text, area text, city text, postal_code text,
  listing_status text, can_order boolean, sku_id uuid, title text, brand text,
  category text, pack_size text, sku_code text, selling_price_paise bigint,
  mrp_paise bigint, image_path text
)
language sql
stable
security definer
set search_path = ''
as $function$
  select
    s.id,
    s.name,
    s.locality,
    s.city,
    s.postal_code,
    'open'::text,
    true,
    ps.id,
    p.title,
    p.brand_name,
    pc.name,
    ps.pack_size_label,
    ps.sku_code,
    spo.selling_price_paise,
    ps.mrp_paise,
    p.image_path
  from public.store_product_offers spo
  join public.stores s on s.id = spo.store_id
  join public.organizations o on o.id = s.organization_id
  join public.product_skus ps on ps.id = spo.sku_id
  join public.products p on p.id = ps.product_id
  left join public.product_categories pc on pc.id = p.category_id
  join public.store_inventory si on si.store_id = spo.store_id and si.sku_id = spo.sku_id
  where o.organization_type = 'retailer'
    and o.status = 'active'
    and s.status = 'active'
    and spo.status = 'published'
    and spo.available_for_sale
    and ps.status = 'active'
    and p.status = 'active'
    and coalesce(si.on_hand_quantity, 0) > coalesce(si.reserved_quantity, 0)
  order by p.title, s.name, ps.pack_size_label;
$function$;

create or replace function public.search_lokli_customer_marketplace_v1(p_query text)
returns table(
  result_type text, store_id uuid, store_name text, area text, city text,
  postal_code text, listing_status text, can_order boolean, sku_id uuid,
  title text, brand text, category text, pack_size text,
  selling_price_paise bigint, mrp_paise bigint, image_path text
)
language sql
stable
security definer
set search_path = ''
as $function$
  with q as (
    select nullif(btrim(p_query), '') as term
  ),
  matched_marts as (
    select
      'mart'::text, s.id, s.name, s.locality, s.city, s.postal_code,
      'open'::text, true, null::uuid, null::text, null::text, null::text,
      null::text, null::bigint, null::bigint, null::text
    from public.stores s
    join public.organizations o on o.id = s.organization_id
    cross join q
    where q.term is not null
      and char_length(q.term) >= 2
      and o.organization_type = 'retailer'
      and o.status = 'active'
      and s.status = 'active'
      and concat_ws(' ', s.name, s.locality, s.city, s.postal_code) ilike '%' || q.term || '%'
    order by s.name
    limit 20
  ),
  matched_products as (
    select
      'product'::text, s.id, s.name, s.locality, s.city, s.postal_code,
      'open'::text,
      true,
      ps.id,
      p.title,
      p.brand_name,
      pc.name,
      ps.pack_size_label,
      spo.selling_price_paise,
      ps.mrp_paise,
      p.image_path
    from public.store_product_offers spo
    join public.stores s on s.id = spo.store_id
    join public.organizations o on o.id = s.organization_id
    join public.product_skus ps on ps.id = spo.sku_id
    join public.products p on p.id = ps.product_id
    left join public.product_categories pc on pc.id = p.category_id
    join public.store_inventory si on si.store_id = s.id and si.sku_id = ps.id
    cross join q
    where q.term is not null
      and char_length(q.term) >= 2
      and o.organization_type = 'retailer'
      and o.status = 'active'
      and s.status = 'active'
      and spo.status = 'published'
      and spo.available_for_sale
      and ps.status = 'active'
      and p.status = 'active'
      and coalesce(si.on_hand_quantity, 0) > coalesce(si.reserved_quantity, 0)
      and concat_ws(' ', p.title, p.brand_name, pc.name, ps.pack_size_label, ps.sku_code) ilike '%' || q.term || '%'
    order by p.title, s.name
    limit 40
  )
  select * from matched_marts
  union all
  select * from matched_products;
$function$;

revoke all on function public.get_lokli_customer_all_retailer_products_v1() from public;
grant execute on function public.get_lokli_customer_all_retailer_products_v1() to anon, authenticated;
revoke all on function public.search_lokli_customer_marketplace_v1(text) from public;
grant execute on function public.search_lokli_customer_marketplace_v1(text) to anon, authenticated;
