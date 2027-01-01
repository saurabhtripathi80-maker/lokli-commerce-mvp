-- Keep recalled retailer batches out of every customer-facing marketplace
-- availability result. The inventory ledger remains unchanged; this is a
-- read-path eligibility correction aligned with reservation and FIFO guards.

CREATE OR REPLACE FUNCTION public.get_lokli_customer_all_retailer_products_v1()
RETURNS TABLE(
  store_id uuid, store_name text, area text, city text, postal_code text,
  listing_status text, can_order boolean, sku_id uuid, title text, brand text,
  category text, pack_size text, sku_code text, selling_price_paise bigint,
  mrp_paise bigint, image_path text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  select s.id, s.name, s.locality, s.city, s.postal_code, 'open'::text, true,
    ps.id, p.title, p.brand_name, pc.name, ps.pack_size_label, ps.sku_code,
    spo.selling_price_paise, ps.mrp_paise, p.image_path
  from public.store_product_offers spo
  join public.stores s on s.id = spo.store_id
  join public.organizations o on o.id = s.organization_id
  join public.product_skus ps on ps.id = spo.sku_id
  join public.products p on p.id = ps.product_id
  left join public.product_categories pc on pc.id = p.category_id
  join public.store_inventory si on si.store_id = spo.store_id and si.sku_id = spo.sku_id
  where o.organization_type = 'retailer' and o.status = 'active' and s.status = 'active'
    and spo.status = 'published' and spo.available_for_sale
    and ps.status = 'active' and p.status = 'active'
    and greatest(
      0,
      coalesce(si.on_hand_quantity, 0)
      - coalesce(si.reserved_quantity, 0)
      - coalesce((
        select sum(b.remaining_quantity)
        from public.inventory_batches b
        where b.store_id = si.store_id and b.sku_id = si.sku_id
          and b.remaining_quantity > 0
          and exists (
            select 1 from public.supplier_product_recall_lots rl
            where rl.source_type = 'retailer_inventory'
              and rl.source_record_id = b.id
              and rl.status not in ('returned', 'cleared')
          )
      ), 0)
    ) > 0
  order by p.title, s.name, ps.pack_size_label;
$function$;

CREATE OR REPLACE FUNCTION public.get_lokli_marketplace_store_catalog(p_store_id uuid)
RETURNS TABLE(
  sku_id uuid, title text, brand text, category text, pack_size text,
  sku_code text, selling_price_paise bigint, mrp_paise bigint,
  available_quantity numeric
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  select
    ps.id, p.title, p.brand_name, pc.name, ps.pack_size_label, ps.sku_code,
    spo.selling_price_paise, ps.mrp_paise,
    greatest(
      0,
      coalesce(si.on_hand_quantity, 0)
      - coalesce(si.reserved_quantity, 0)
      - coalesce((
        select sum(b.remaining_quantity)
        from public.inventory_batches b
        where b.store_id = si.store_id and b.sku_id = si.sku_id
          and b.remaining_quantity > 0
          and exists (
            select 1 from public.supplier_product_recall_lots rl
            where rl.source_type = 'retailer_inventory'
              and rl.source_record_id = b.id
              and rl.status not in ('returned', 'cleared')
          )
      ), 0)
    )
  from public.store_product_offers spo
  join public.stores s on s.id = spo.store_id
  join public.organizations o on o.id = s.organization_id
  join public.product_skus ps on ps.id = spo.sku_id
  join public.products p on p.id = ps.product_id
  left join public.product_categories pc on pc.id = p.category_id
  left join public.store_inventory si on si.store_id = spo.store_id and si.sku_id = spo.sku_id
  where spo.store_id = p_store_id
    and spo.status = 'published' and spo.available_for_sale
    and s.status = 'active' and o.status = 'active' and o.organization_type = 'retailer'
    and ps.status = 'active' and p.status = 'active'
    and greatest(
      0,
      coalesce(si.on_hand_quantity, 0)
      - coalesce(si.reserved_quantity, 0)
      - coalesce((
        select sum(b.remaining_quantity)
        from public.inventory_batches b
        where b.store_id = si.store_id and b.sku_id = si.sku_id
          and b.remaining_quantity > 0
          and exists (
            select 1 from public.supplier_product_recall_lots rl
            where rl.source_type = 'retailer_inventory'
              and rl.source_record_id = b.id
              and rl.status not in ('returned', 'cleared')
          )
      ), 0)
    ) > 0
  order by p.title, ps.pack_size_label;
$function$;

CREATE OR REPLACE FUNCTION public.get_lokli_marketplace_store_catalog_v2(p_store_id uuid)
RETURNS TABLE(
  sku_id uuid, title text, brand text, category text, pack_size text,
  sku_code text, selling_price_paise bigint, mrp_paise bigint,
  image_path text, offer_created_at timestamp with time zone
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  select
    ps.id, p.title, p.brand_name, pc.name, ps.pack_size_label, ps.sku_code,
    spo.selling_price_paise, ps.mrp_paise, p.image_path, spo.created_at
  from public.store_product_offers spo
  join public.stores s on s.id = spo.store_id
  join public.organizations o on o.id = s.organization_id
  join public.product_skus ps on ps.id = spo.sku_id
  join public.products p on p.id = ps.product_id
  left join public.product_categories pc on pc.id = p.category_id
  left join public.store_inventory si on si.store_id = spo.store_id and si.sku_id = spo.sku_id
  where spo.store_id = p_store_id
    and spo.status = 'published' and spo.available_for_sale
    and s.status = 'active' and o.status = 'active' and o.organization_type = 'retailer'
    and ps.status = 'active' and p.status = 'active'
    and greatest(
      0,
      coalesce(si.on_hand_quantity, 0)
      - coalesce(si.reserved_quantity, 0)
      - coalesce((
        select sum(b.remaining_quantity)
        from public.inventory_batches b
        where b.store_id = si.store_id and b.sku_id = si.sku_id
          and b.remaining_quantity > 0
          and exists (
            select 1 from public.supplier_product_recall_lots rl
            where rl.source_type = 'retailer_inventory'
              and rl.source_record_id = b.id
              and rl.status not in ('returned', 'cleared')
          )
      ), 0)
    ) > 0
  order by spo.created_at desc, p.title, ps.pack_size_label;
$function$;

CREATE OR REPLACE FUNCTION public.search_lokli_customer_marketplace_v1(p_query text)
RETURNS TABLE(
  result_type text, store_id uuid, store_name text, area text, city text,
  postal_code text, listing_status text, can_order boolean, sku_id uuid,
  title text, brand text, category text, pack_size text,
  selling_price_paise bigint, mrp_paise bigint, image_path text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  with q as (select nullif(btrim(p_query), '') as term),
  matched_marts as (
    select 'mart'::text, s.id, s.name, s.locality, s.city, s.postal_code,
      'open'::text, true, null::uuid, null::text, null::text, null::text,
      null::text, null::bigint, null::bigint, null::text
    from public.stores s
    join public.organizations o on o.id = s.organization_id
    cross join q
    where q.term is not null and char_length(q.term) >= 2
      and o.organization_type = 'retailer' and o.status = 'active' and s.status = 'active'
      and concat_ws(' ', s.name, s.locality, s.city, s.postal_code) ilike '%' || q.term || '%'
    order by s.name limit 20
  ),
  matched_products as (
    select 'product'::text, s.id, s.name, s.locality, s.city, s.postal_code,
      'open'::text, true, ps.id, p.title, p.brand_name, pc.name, ps.pack_size_label,
      spo.selling_price_paise, ps.mrp_paise, p.image_path
    from public.store_product_offers spo
    join public.stores s on s.id = spo.store_id
    join public.organizations o on o.id = s.organization_id
    join public.product_skus ps on ps.id = spo.sku_id
    join public.products p on p.id = ps.product_id
    left join public.product_categories pc on pc.id = p.category_id
    join public.store_inventory si on si.store_id = s.id and si.sku_id = ps.id
    cross join q
    where q.term is not null and char_length(q.term) >= 2
      and o.organization_type = 'retailer' and o.status = 'active' and s.status = 'active'
      and spo.status = 'published' and spo.available_for_sale
      and ps.status = 'active' and p.status = 'active'
      and greatest(
        0,
        coalesce(si.on_hand_quantity, 0)
        - coalesce(si.reserved_quantity, 0)
        - coalesce((
          select sum(b.remaining_quantity)
          from public.inventory_batches b
          where b.store_id = si.store_id and b.sku_id = si.sku_id
            and b.remaining_quantity > 0
            and exists (
              select 1 from public.supplier_product_recall_lots rl
              where rl.source_type = 'retailer_inventory'
                and rl.source_record_id = b.id
                and rl.status not in ('returned', 'cleared')
            )
        ), 0)
      ) > 0
      and concat_ws(' ', p.title, p.brand_name, pc.name, ps.pack_size_label, ps.sku_code) ilike '%' || q.term || '%'
    order by p.title, s.name limit 40
  )
  select * from matched_marts union all select * from matched_products;
$function$;

-- Preserve the public customer-read and authenticated execution contracts.
GRANT EXECUTE ON FUNCTION public.get_lokli_customer_all_retailer_products_v1() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_lokli_marketplace_store_catalog(uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_lokli_marketplace_store_catalog_v2(uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.search_lokli_customer_marketplace_v1(text) TO anon, authenticated;
