-- Live Admin product catalogue: retailer-owned inventory is visible with store attribution.
-- Summary counts deduplicate equivalent products across retailer stores by normalized
-- product title + brand (category is classification, not identity); SKU/pack variants remain visible under their listing.
create or replace function public.get_lokli_company_admin_product_catalogue(
  p_query text default null,
  p_category_name text default null,
  p_brand_name text default null,
  p_limit integer default 50,
  p_offset integer default 0
) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_result jsonb;
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  if not exists (
    select 1
    from private.company_admin_grants g
    where g.user_id = v_actor
      and g.grant_status = 'active'
      and (
        g.staff_role = 'super_admin'
        or g.permissions @> array['platform.read']::text[]
      )
  ) then
    raise exception 'Company Admin platform read permission required' using errcode = '42501';
  end if;

  with product_rows as (
    select
      p.id, p.title, p.brand_name, p.status, p.owner_store_id, p.category_id,
      c.name as category_name, p.created_at,
      s.name as store_name, o.name as retailer_name,
      (select count(*)::int from public.product_skus sku where sku.product_id = p.id) as sku_count
    from public.products p
    left join public.product_categories c on c.id = p.category_id
    left join public.stores s on s.id = p.owner_store_id
    left join public.organizations o on o.id = s.organization_id
  ),
  filtered_rows as (
    select pr.*
    from product_rows pr
    where (nullif(btrim(coalesce(p_category_name,'')), '') is null
      or lower(coalesce(pr.category_name,'Uncategorised')) = lower(btrim(p_category_name)))
      and (nullif(btrim(coalesce(p_brand_name,'')), '') is null
      or lower(coalesce(nullif(btrim(pr.brand_name),''),'Unbranded')) = lower(btrim(p_brand_name)))
      and (
        nullif(btrim(coalesce(p_query,'')), '') is null
        or concat_ws(' ',pr.title,pr.brand_name,pr.category_name,pr.store_name,pr.retailer_name,pr.status) ilike '%'||btrim(p_query)||'%'
        or exists (
          select 1 from public.product_skus sku
          where sku.product_id=pr.id
            and concat_ws(' ',sku.sku_code,sku.barcode,sku.pack_size_label,sku.hsn_code) ilike '%'||btrim(p_query)||'%'
        )
      )
  ),
  unique_rows as (
    select distinct
      lower(regexp_replace(btrim(p.title), '[[:space:]]+', ' ', 'g')) as normalized_title,
      lower(regexp_replace(btrim(coalesce(p.brand_name,'')), '[[:space:]]+', ' ', 'g')) as normalized_brand
    from public.products p
  ),
  category_stats as (
    select coalesce(c.name,'Uncategorised') as label,
      count(distinct (lower(regexp_replace(btrim(p.title), '[[:space:]]+', ' ', 'g')),lower(regexp_replace(btrim(coalesce(p.brand_name,'')), '[[:space:]]+', ' ', 'g'))))::int as product_count
    from public.products p
    left join public.product_categories c on c.id=p.category_id
    group by coalesce(c.name,'Uncategorised')
  ),
  brand_stats as (
    select coalesce(nullif(btrim(p.brand_name),''),'Unbranded') as label,
      count(distinct (lower(regexp_replace(btrim(p.title), '[[:space:]]+', ' ', 'g')),lower(regexp_replace(btrim(coalesce(p.brand_name,'')), '[[:space:]]+', ' ', 'g'))))::int as product_count
    from public.products p
    group by coalesce(nullif(btrim(p.brand_name),''),'Unbranded')
  )
  select jsonb_build_object(
    'summary', jsonb_build_object(
      'total_unique_products', (select count(*)::int from unique_rows),
      'total_product_listings', (select count(*)::int from public.products),
      'retailer_product_listings', (select count(*)::int from public.products where owner_store_id is not null),
      'duplicate_listings', greatest(0,(select count(*)::int from public.products)-(select count(*)::int from unique_rows)),
      'filtered_unique_products', (
        select count(*)::int from (
          select distinct lower(regexp_replace(btrim(title), '[[:space:]]+', ' ', 'g')),lower(regexp_replace(btrim(coalesce(brand_name,'')), '[[:space:]]+', ' ', 'g'))
          from filtered_rows
        ) unique_filtered
      ),
      'filtered_listings', (select count(*)::int from filtered_rows)
    ),
    'categories', coalesce((select jsonb_agg(jsonb_build_object('label',label,'product_count',product_count) order by product_count desc,label) from category_stats),'[]'::jsonb),
    'brands', coalesce((select jsonb_agg(jsonb_build_object('label',label,'product_count',product_count) order by product_count desc,label) from brand_stats),'[]'::jsonb),
    'products', coalesce((
      select jsonb_agg(to_jsonb(page_rows) order by page_rows.created_at desc)
      from (
        select id,title,brand_name,status,owner_store_id,category_id,category_name,
          created_at,store_name,retailer_name,sku_count
        from filtered_rows
        order by created_at desc,id
        limit greatest(1,least(coalesce(p_limit,50),100))
        offset greatest(0,coalesce(p_offset,0))
      ) page_rows
    ),'[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$function$;

revoke all on function public.get_lokli_company_admin_product_catalogue(text,text,text,integer,integer) from public, anon;
grant execute on function public.get_lokli_company_admin_product_catalogue(text,text,text,integer,integer) to authenticated;
