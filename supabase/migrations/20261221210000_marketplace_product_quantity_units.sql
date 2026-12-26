-- Expose each SKU's configured quantity unit in customer marketplace product RPCs.
drop function if exists public.get_lokli_customer_all_retailer_products_v1();
create function public.get_lokli_customer_all_retailer_products_v1()
returns table(
  store_id uuid, store_name text, area text, city text, postal_code text,
  listing_status text, can_order boolean, sku_id uuid, title text, brand text,
  category text, pack_size text, quantity_unit text, sku_code text,
  selling_price_paise bigint, mrp_paise bigint, image_path text
)
language sql stable security definer set search_path=''
as $function$
  select s.id,s.name,s.locality,s.city,s.postal_code,'open'::text,true,
    ps.id,p.title,p.brand_name,pc.name,ps.pack_size_label,ps.quantity_unit,ps.sku_code,
    spo.selling_price_paise,ps.mrp_paise,p.image_path
  from public.store_product_offers spo
  join public.stores s on s.id=spo.store_id
  join public.organizations o on o.id=s.organization_id
  join public.product_skus ps on ps.id=spo.sku_id
  join public.products p on p.id=ps.product_id
  left join public.product_categories pc on pc.id=p.category_id
  join public.store_inventory si on si.store_id=spo.store_id and si.sku_id=spo.sku_id
  where o.organization_type='retailer' and o.status='active' and s.status='active'
    and spo.status='published' and spo.available_for_sale
    and ps.status='active' and p.status='active'
    and greatest(0,coalesce(si.on_hand_quantity,0)-coalesce(si.reserved_quantity,0)-coalesce((
      select sum(b.remaining_quantity) from public.inventory_batches b
      where b.store_id=si.store_id and b.sku_id=si.sku_id and b.remaining_quantity>0
        and exists(select 1 from public.supplier_product_recall_lots rl
          where rl.source_type='retailer_inventory' and rl.source_record_id=b.id
            and rl.status not in ('returned','cleared'))
    ),0))>0
  order by p.title,s.name,ps.pack_size_label;
$function$;
grant execute on function public.get_lokli_customer_all_retailer_products_v1() to anon,authenticated;

drop function if exists public.get_lokli_marketplace_store_catalog_v2(uuid);
create function public.get_lokli_marketplace_store_catalog_v2(p_store_id uuid)
returns table(
  sku_id uuid,title text,brand text,category text,pack_size text,quantity_unit text,
  sku_code text,selling_price_paise bigint,mrp_paise bigint,image_path text,offer_created_at timestamptz
)
language sql stable security definer set search_path=''
as $function$
  select ps.id,p.title,p.brand_name,pc.name,ps.pack_size_label,ps.quantity_unit,ps.sku_code,
    spo.selling_price_paise,ps.mrp_paise,p.image_path,spo.created_at
  from public.store_product_offers spo
  join public.stores s on s.id=spo.store_id
  join public.organizations o on o.id=s.organization_id
  join public.product_skus ps on ps.id=spo.sku_id
  join public.products p on p.id=ps.product_id
  left join public.product_categories pc on pc.id=p.category_id
  left join public.store_inventory si on si.store_id=spo.store_id and si.sku_id=spo.sku_id
  where spo.store_id=p_store_id and spo.status='published' and spo.available_for_sale
    and s.status='active' and o.status='active' and o.organization_type='retailer'
    and ps.status='active' and p.status='active'
    and greatest(0,coalesce(si.on_hand_quantity,0)-coalesce(si.reserved_quantity,0)-coalesce((
      select sum(b.remaining_quantity) from public.inventory_batches b
      where b.store_id=si.store_id and b.sku_id=si.sku_id and b.remaining_quantity>0
        and exists(select 1 from public.supplier_product_recall_lots rl
          where rl.source_type='retailer_inventory' and rl.source_record_id=b.id
            and rl.status not in ('returned','cleared'))
    ),0))>0
  order by spo.created_at desc,p.title,ps.pack_size_label;
$function$;
grant execute on function public.get_lokli_marketplace_store_catalog_v2(uuid) to anon,authenticated;
