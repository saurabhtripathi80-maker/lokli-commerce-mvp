create or replace function public.search_lokli_master_catalogue(p_query text default null,p_limit integer default 100,p_offset integer default 0)
returns table(
 product_id uuid,title text,brand_name text,description text,image_path text,category_id uuid,
 sku_id uuid,sku_code text,barcode text,pack_size_label text,quantity_unit text,pack_quantity numeric,
 mrp_paise bigint,gst_rate numeric,hsn_code text
)
language sql stable security invoker set search_path=''
as $$
 select p.id,p.title,p.brand_name,p.description,p.image_path,p.category_id,
  ps.id,ps.sku_code,ps.barcode,ps.pack_size_label,ps.quantity_unit,ps.pack_quantity,
  ps.mrp_paise,ps.gst_rate,ps.hsn_code
 from public.products p
 join public.product_skus ps on ps.product_id=p.id
 where p.status='active' and ps.status='active'
  and (nullif(btrim(coalesce(p_query,'')),'') is null
   or position(lower(btrim(p_query)) in lower(concat_ws(' ',p.title,p.brand_name,ps.sku_code,ps.barcode,ps.pack_size_label,ps.hsn_code)))>0)
 order by case when nullif(btrim(coalesce(p_query,'')),'') is not null and lower(coalesce(ps.barcode,''))=lower(btrim(p_query)) then 0 else 1 end,p.title,ps.pack_size_label
 limit greatest(1,least(coalesce(p_limit,100),200)) offset greatest(0,coalesce(p_offset,0));
$$;
revoke all on function public.search_lokli_master_catalogue(text,integer,integer) from public;
grant execute on function public.search_lokli_master_catalogue(text,integer,integer) to anon,authenticated;