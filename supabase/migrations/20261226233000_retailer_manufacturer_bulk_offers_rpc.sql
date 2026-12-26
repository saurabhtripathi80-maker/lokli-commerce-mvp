create or replace function public.get_lokli_retailer_manufacturer_bulk_offers_v1(p_store_id uuid)
returns table(
  sku_id uuid,
  manufacturer_organization_id uuid,
  manufacturer_name text,
  product_id uuid,
  product_name text,
  brand_name text,
  sku_code text,
  pack_size_label text,
  mrp_paise bigint,
  wholesale_price_paise bigint,
  minimum_order_quantity numeric,
  price_tiers jsonb
)
language plpgsql
stable
security definer
set search_path=''
as $function$
declare
  v_buyer uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode='28000';
  end if;
  if not private.has_store_permission(p_store_id,'inventory.adjust') then
    raise exception 'Retailer purchasing permission required' using errcode='42501';
  end if;

  select s.organization_id
    into v_buyer
  from public.stores s
  where s.id=p_store_id
    and s.status='active';

  if v_buyer is null then
    raise exception 'Active retailer store not found' using errcode='42501';
  end if;

  return query
  select
    mpl.sku_id,
    mp.organization_id,
    o.name::text,
    p.id,
    p.title::text,
    p.brand_name::text,
    sku.sku_code::text,
    sku.pack_size_label::text,
    sku.mrp_paise::bigint,
    mpl.wholesale_price_paise::bigint,
    mpl.minimum_order_quantity,
    coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'minimum_quantity', tier.minimum_quantity,
          'unit_price_paise', tier.unit_price_paise,
          'discount_percent', tier.discount_percent,
          'retailer_specific', tier.retailer_specific,
          'valid_from', tier.valid_from,
          'created_at', tier.created_at
        )
        order by tier.minimum_quantity desc
      )
      from (
        select distinct on (pli.minimum_quantity)
          pli.minimum_quantity,
          pli.unit_price_paise,
          pli.discount_percent,
          coalesce(pli.retailer_organization_id=v_buyer,false) as retailer_specific,
          pl.valid_from,
          pl.created_at
        from private.manufacturer_price_list_items pli
        join private.manufacturer_price_lists pl on pl.id=pli.price_list_id
        where pli.manufacturer_product_listing_id=mpl.id
          and (pli.retailer_organization_id is null or pli.retailer_organization_id=v_buyer)
          and pl.status='active'
          and pl.valid_from<=now()
          and (pl.valid_until is null or pl.valid_until>now())
        order by
          pli.minimum_quantity,
          coalesce(pli.retailer_organization_id=v_buyer,false) desc,
          pl.valid_from desc,
          pl.created_at desc
      ) tier
    ),'[]'::jsonb)
  from public.manufacturer_product_listings mpl
  join private.manufacturer_profiles mp
    on mp.organization_id=mpl.manufacturer_organization_id
   and mp.onboarding_status='approved'
  join public.organizations o on o.id=mp.organization_id
  join public.products p
    on p.id=mpl.product_id
   and p.status='active'
   and p.owner_store_id is null
  join public.product_skus sku
    on sku.id=mpl.sku_id
   and sku.status='active'
  where mpl.availability_status='active'
  order by o.name,p.title,sku.sku_code;
end;
$function$;

revoke all on function public.get_lokli_retailer_manufacturer_bulk_offers_v1(uuid) from public,anon;
grant execute on function public.get_lokli_retailer_manufacturer_bulk_offers_v1(uuid) to authenticated,service_role;
comment on function public.get_lokli_retailer_manufacturer_bulk_offers_v1(uuid) is
'Returns approved manufacturer SKUs and currently valid public/store-specific wholesale quantity tiers to an authorized active retailer store; no retailer assortment is required.';
