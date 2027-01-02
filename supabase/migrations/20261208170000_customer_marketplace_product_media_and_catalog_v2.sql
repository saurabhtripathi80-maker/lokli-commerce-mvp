insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('product-media','product-media',true,5242880,array['image/jpeg','image/png','image/webp','image/avif'])
on conflict(id) do update set public=true,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists product_media_public_read on storage.objects;
create policy product_media_public_read on storage.objects for select to public using(bucket_id='product-media');

create or replace function public.get_lokli_marketplace_store_catalog_v2(p_store_id uuid)
returns table(
 sku_id uuid,title text,brand text,category text,pack_size text,sku_code text,
 selling_price_paise bigint,mrp_paise bigint,available_quantity numeric,image_path text
)
language sql stable security definer set search_path=''
as $$
 select ps.id,p.title,p.brand_name,pc.name,ps.pack_size_label,ps.sku_code,
  spo.selling_price_paise,ps.mrp_paise,
  greatest(0,coalesce(si.on_hand_quantity,0)-coalesce(si.reserved_quantity,0)),p.image_path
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
  and coalesce(si.on_hand_quantity,0)>coalesce(si.reserved_quantity,0)
 order by p.title,ps.pack_size_label;
$$;
revoke all on function public.get_lokli_marketplace_store_catalog_v2(uuid) from public;
grant execute on function public.get_lokli_marketplace_store_catalog_v2(uuid) to anon,authenticated;
