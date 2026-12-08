-- Admin-controlled promotion of staged product data into the shared master.
-- Share-alike datasets are deliberately blocked from the proprietary master until a separate legal/data architecture is approved.
create table if not exists public.product_catalog_provenance (
 id uuid primary key default gen_random_uuid(),
 product_id uuid not null references public.products(id) on delete cascade,
 sku_id uuid not null references public.product_skus(id) on delete cascade,
 import_row_id uuid not null unique references public.product_catalog_import_rows(id) on delete restrict,
 source_name text not null,
 source_url text not null,
 source_terms_url text,
 source_record_key text not null,
 data_license text not null,
 attribution_text text not null,
 share_alike_required boolean not null default false,
 snapshot_date date,
 imported_at timestamptz not null default now(),
 created_by uuid not null references auth.users(id) on delete restrict
);
create index if not exists product_catalog_provenance_product_idx on public.product_catalog_provenance(product_id);
alter table public.product_catalog_provenance enable row level security;
revoke all on public.product_catalog_provenance from anon;
grant select,insert on public.product_catalog_provenance to authenticated;
drop policy if exists product_catalog_provenance_admin_all on public.product_catalog_provenance;
create policy product_catalog_provenance_admin_all on public.product_catalog_provenance
 for all to authenticated using(private.is_platform_admin()) with check(private.is_platform_admin());

create or replace function public.review_lokli_catalog_import_row(
 p_row_id uuid,
 p_decision text,
 p_review_note text default null
)
returns table(result_status text, product_id uuid, sku_id uuid, result_message text)
language plpgsql
security invoker
set search_path=''
as $$
declare
 v_row public.product_catalog_import_rows%rowtype;
 v_batch public.product_catalog_import_batches%rowtype;
 v_product public.products%rowtype;
 v_sku public.product_skus%rowtype;
 v_barcode text;
 v_sku_code text;
 v_match_sku_id uuid;
 v_match_product_id uuid;
begin
 if not private.is_platform_admin() then
  raise exception 'Platform admin access required' using errcode='42501';
 end if;
 if p_decision not in ('approve','reject') then
  raise exception 'Decision must be approve or reject';
 end if;

 select * into v_row from public.product_catalog_import_rows where id=p_row_id for update;
 if not found then raise exception 'Import row not found'; end if;
 select * into v_batch from public.product_catalog_import_batches where id=v_row.batch_id;
 if not found then raise exception 'Import batch not found'; end if;

 if p_decision='reject' then
  update public.product_catalog_import_rows
   set validation_status='rejected',reviewed_by=auth.uid(),reviewed_at=now(),
       validation_errors=coalesce(validation_errors,'[]'::jsonb) || jsonb_build_array(coalesce(nullif(btrim(p_review_note),''),'Rejected by Lokli admin')),
       updated_at=now()
   where id=p_row_id;
  return query select 'rejected'::text,null::uuid,null::uuid,'Record rejected; shared master unchanged'::text;
  return;
 end if;

 if v_row.validation_status not in ('valid','needs_review','pending') then
  raise exception 'Only pending or reviewable rows can be approved';
 end if;
 if v_batch.terms_reviewed_at is null or v_batch.share_alike_required then
  raise exception 'Source terms are not cleared for Lokli shared master. Share-alike sources require separate legal/data architecture review.';
 end if;
 if nullif(btrim(v_row.product_title),'') is null or nullif(btrim(v_row.brand_name),'') is null
    or nullif(btrim(v_row.pack_size_label),'') is null or coalesce(v_row.mrp_paise,0)<=0
    or nullif(btrim(v_row.quantity_unit),'') is null or coalesce(v_row.pack_quantity,0)<=0
    or v_row.category_id is null then
  raise exception 'Product title, brand, pack label, positive MRP, unit, pack quantity and category are mandatory';
 end if;
 if jsonb_typeof(coalesce(v_row.validation_errors,'[]'::jsonb))='array'
    and jsonb_array_length(coalesce(v_row.validation_errors,'[]'::jsonb))>0 then
  raise exception 'Resolve validation errors before approval';
 end if;

 v_barcode := nullif(regexp_replace(coalesce(v_row.barcode,''),'[^0-9]','','g'),'');
 if v_barcode is not null then
  select ps.* into v_sku
   from public.product_skus ps join public.products p on p.id=ps.product_id
   where regexp_replace(coalesce(ps.barcode,''),'[^0-9]','','g')=v_barcode
   order by ps.created_at limit 1;
  if found then
   select * into v_product from public.products where id=v_sku.product_id;
   if lower(btrim(v_product.title))<>lower(btrim(v_row.product_title))
      or lower(btrim(coalesce(v_product.brand_name,'')))<>lower(btrim(coalesce(v_row.brand_name,'')))
      or lower(btrim(coalesce(v_sku.pack_size_label,'')))<>lower(btrim(coalesce(v_row.pack_size_label,''))) then
    update public.product_catalog_import_rows
     set validation_status='needs_review',
         validation_errors=coalesce(validation_errors,'[]'::jsonb) || jsonb_build_array('Barcode already exists but title, brand or pack size differs; manual identity check required'),
         reviewed_by=auth.uid(),reviewed_at=now(),updated_at=now()
     where id=p_row_id;
    return query select 'needs_review'::text,null::uuid,null::uuid,'Barcode conflict detected; no master changes made'::text;
    return;
   end if;
   update public.product_catalog_import_rows
    set validation_status='approved',approved_product_id=v_product.id,approved_sku_id=v_sku.id,
        reviewed_by=auth.uid(),reviewed_at=now(),updated_at=now()
    where id=p_row_id;
   insert into public.product_catalog_provenance(product_id,sku_id,import_row_id,source_name,source_url,source_terms_url,source_record_key,data_license,attribution_text,share_alike_required,snapshot_date,created_by)
   values(v_product.id,v_sku.id,p_row_id,v_batch.source_name,v_batch.source_url,v_batch.source_terms_url,v_row.source_record_key,v_row.data_license,v_batch.attribution_text,v_batch.share_alike_required,v_batch.snapshot_date,auth.uid());
   return query select 'approved'::text,v_product.id,v_sku.id,'Matched existing product and SKU; master price and details were not overwritten'::text;
   return;
  end if;
 end if;

 select p.id,ps.id into v_match_product_id,v_match_sku_id
 from public.products p join public.product_skus ps on ps.product_id=p.id
 where lower(btrim(p.title))=lower(btrim(v_row.product_title))
   and lower(btrim(coalesce(p.brand_name,'')))=lower(btrim(coalesce(v_row.brand_name,'')))
   and lower(btrim(coalesce(ps.pack_size_label,'')))=lower(btrim(coalesce(v_row.pack_size_label,'')))
 order by p.created_at limit 1;
 if found then
  select * into v_product from public.products where id=v_match_product_id;
  select * into v_sku from public.product_skus where id=v_match_sku_id;
  update public.product_catalog_import_rows set validation_status='approved',approved_product_id=v_product.id,approved_sku_id=v_sku.id,reviewed_by=auth.uid(),reviewed_at=now(),updated_at=now() where id=p_row_id;
  insert into public.product_catalog_provenance(product_id,sku_id,import_row_id,source_name,source_url,source_terms_url,source_record_key,data_license,attribution_text,share_alike_required,snapshot_date,created_by)
  values(v_product.id,v_sku.id,p_row_id,v_batch.source_name,v_batch.source_url,v_batch.source_terms_url,v_row.source_record_key,v_row.data_license,v_batch.attribution_text,v_batch.share_alike_required,v_batch.snapshot_date,auth.uid());
  return query select 'approved'::text,v_product.id,v_sku.id,'Matched existing product by brand, title and pack; no master fields overwritten'::text;
  return;
 end if;

 insert into public.products(category_id,title,brand_name,description,image_path,status)
 values(v_row.category_id,btrim(v_row.product_title),btrim(v_row.brand_name),null,null,'active')
 returning * into v_product;
 v_sku_code := 'LOKLI-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,12));
 insert into public.product_skus(product_id,sku_code,barcode,pack_size_label,quantity_unit,pack_quantity,mrp_paise,gst_rate,hsn_code,status)
 values(v_product.id,v_sku_code,v_barcode,btrim(v_row.pack_size_label),lower(btrim(v_row.quantity_unit)),v_row.pack_quantity,v_row.mrp_paise,coalesce(v_row.gst_rate,0),v_row.hsn_code,'active')
 returning * into v_sku;

 insert into public.product_catalog_provenance(product_id,sku_id,import_row_id,source_name,source_url,source_terms_url,source_record_key,data_license,attribution_text,share_alike_required,snapshot_date,created_by)
 values(v_product.id,v_sku.id,p_row_id,v_batch.source_name,v_batch.source_url,v_batch.source_terms_url,v_row.source_record_key,v_row.data_license,v_batch.attribution_text,v_batch.share_alike_required,v_batch.snapshot_date,auth.uid());
 update public.product_catalog_import_rows
  set validation_status='approved',approved_product_id=v_product.id,approved_sku_id=v_sku.id,
      reviewed_by=auth.uid(),reviewed_at=now(),updated_at=now()
  where id=p_row_id;
 return query select 'approved'::text,v_product.id,v_sku.id,'Product and SKU added to shared master'::text;
end;
$$;
revoke all on function public.review_lokli_catalog_import_row(uuid,text,text) from public;
grant execute on function public.review_lokli_catalog_import_row(uuid,text,text) to authenticated;
