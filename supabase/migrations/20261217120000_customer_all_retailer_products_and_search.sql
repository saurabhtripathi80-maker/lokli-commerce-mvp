-- Customer marketplace: show all retailer-owned onboarded products as well as
-- published, orderable products. Draft retailer products are visible as Coming soon
-- without exposing draft prices, street addresses, or exact stock.
create or replace function public.get_lokli_customer_all_retailer_products_v1()
returns table (
  store_id uuid,
  store_name text,
  area text,
  city text,
  postal_code text,
  listing_status text,
  can_order boolean,
  sku_id uuid,
  title text,
  brand text,
  category text,
  pack_size text,
  sku_code text,
  selling_price_paise bigint,
  mrp_paise bigint,
  image_path text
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
    case when o.status = 'active' and s.status = 'active' then 'open' else 'opening_soon' end,
    (o.status = 'active' and s.status = 'active'
      and spo.status = 'published' and spo.available_for_sale
      and coalesce(si.on_hand_quantity, 0) > coalesce(si.reserved_quantity, 0)),
    ps.id,
    p.title,
    p.brand_name,
    pc.name,
    ps.pack_size_label,
    ps.sku_code,
    case when o.status = 'active' and s.status = 'active'
      and spo.status = 'published' and spo.available_for_sale
      and coalesce(si.on_hand_quantity, 0) > coalesce(si.reserved_quantity, 0)
      then spo.selling_price_paise else null end,
    case when o.status = 'active' and s.status = 'active'
      and spo.status = 'published' and spo.available_for_sale
      and coalesce(si.on_hand_quantity, 0) > coalesce(si.reserved_quantity, 0)
      then ps.mrp_paise else null end,
    p.image_path
  from public.store_product_offers spo
  join public.stores s on s.id = spo.store_id
  join public.organizations o on o.id = s.organization_id
  join public.product_skus ps on ps.id = spo.sku_id
  join public.products p on p.id = ps.product_id
  left join public.product_categories pc on pc.id = p.category_id
  left join public.store_inventory si on si.store_id = spo.store_id and si.sku_id = spo.sku_id
  where o.organization_type = 'retailer'
    and o.status in ('pending', 'active')
    and s.status in ('draft', 'active')
    and ps.status = 'active'
    and p.status = 'active'
    and (
      (o.status = 'active' and s.status = 'active'
        and spo.status = 'published' and spo.available_for_sale
        and coalesce(si.on_hand_quantity, 0) > coalesce(si.reserved_quantity, 0))
      or p.owner_store_id = s.id
    )
  order by p.title, s.name, ps.pack_size_label;
$function$;

create or replace function public.search_lokli_customer_marketplace_v1(p_query text)
returns table (
  result_type text,
  store_id uuid,
  store_name text,
  area text,
  city text,
  postal_code text,
  listing_status text,
  can_order boolean,
  sku_id uuid,
  title text,
  brand text,
  category text,
  pack_size text,
  selling_price_paise bigint,
  mrp_paise bigint,
  image_path text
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
      'mart'::text as result_type,
      s.id as store_id,
      s.name as store_name,
      s.locality as area,
      s.city,
      s.postal_code,
      case when o.status = 'active' and s.status = 'active' then 'open' else 'opening_soon' end as listing_status,
      (o.status = 'active' and s.status = 'active') as can_order,
      null::uuid as sku_id,
      null::text as title,
      null::text as brand,
      null::text as category,
      null::text as pack_size,
      null::bigint as selling_price_paise,
      null::bigint as mrp_paise,
      null::text as image_path
    from public.stores s
    join public.organizations o on o.id = s.organization_id
    cross join q
    where q.term is not null
      and char_length(q.term) >= 2
      and o.organization_type = 'retailer'
      and o.status in ('pending', 'active')
      and s.status in ('draft', 'active')
      and concat_ws(' ', s.name, s.locality, s.city, s.postal_code) ilike '%' || q.term || '%'
    order by s.name
    limit 20
  ),
  matched_products as (
    select
      'product'::text as result_type,
      s.id as store_id,
      s.name as store_name,
      s.locality as area,
      s.city,
      s.postal_code,
      case when o.status = 'active' and s.status = 'active' then 'open' else 'opening_soon' end as listing_status,
      (o.status = 'active' and s.status = 'active'
        and spo.status = 'published' and spo.available_for_sale
        and coalesce(si.on_hand_quantity, 0) > coalesce(si.reserved_quantity, 0)) as can_order,
      ps.id as sku_id,
      p.title,
      p.brand_name as brand,
      pc.name as category,
      ps.pack_size_label as pack_size,
      case when o.status = 'active' and s.status = 'active'
        and spo.status = 'published' and spo.available_for_sale
        and coalesce(si.on_hand_quantity, 0) > coalesce(si.reserved_quantity, 0)
        then spo.selling_price_paise else null end as selling_price_paise,
      case when o.status = 'active' and s.status = 'active'
        and spo.status = 'published' and spo.available_for_sale
        and coalesce(si.on_hand_quantity, 0) > coalesce(si.reserved_quantity, 0)
        then ps.mrp_paise else null end as mrp_paise,
      p.image_path
    from public.store_product_offers spo
    join public.stores s on s.id = spo.store_id
    join public.organizations o on o.id = s.organization_id
    join public.product_skus ps on ps.id = spo.sku_id
    join public.products p on p.id = ps.product_id
    left join public.product_categories pc on pc.id = p.category_id
    left join public.store_inventory si on si.store_id = s.id and si.sku_id = ps.id
    cross join q
    where q.term is not null
      and char_length(q.term) >= 2
      and o.organization_type = 'retailer'
      and o.status in ('pending', 'active')
      and s.status in ('draft', 'active')
      and ps.status = 'active'
      and p.status = 'active'
      and (
        (o.status = 'active' and s.status = 'active'
          and spo.status = 'published' and spo.available_for_sale
          and coalesce(si.on_hand_quantity, 0) > coalesce(si.reserved_quantity, 0))
        or p.owner_store_id = s.id
      )
      and concat_ws(' ', p.title, p.brand_name, pc.name, ps.pack_size_label, ps.sku_code) ilike '%' || q.term || '%'
    order by p.title, s.name
    limit 40
  )
  select * from matched_marts
  union all
  select * from matched_products;
$function$;

revoke all on function public.get_lokli_customer_all_retailer_products_v1() from public;
revoke all on function public.search_lokli_customer_marketplace_v1(text) from public;
grant execute on function public.get_lokli_customer_all_retailer_products_v1() to anon, authenticated;
grant execute on function public.search_lokli_customer_marketplace_v1(text) to anon, authenticated;
