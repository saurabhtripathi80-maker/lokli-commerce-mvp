-- Enforce GS1 GTIN check digits and prevent imports from silently re-linking inactive master records.
create or replace function private.is_valid_gtin(p_value text)
returns boolean language plpgsql immutable strict set search_path=''
as $$
declare v_digits text:=regexp_replace(btrim(p_value),'[ -]','','g'); v_sum integer:=0; v_weight integer:=3; v_index integer;
begin
 if translate(btrim(p_value),'0123456789 -','') <> '' then return false; end if;
 if length(v_digits) not in (8,12,13,14) then return false; end if;
 for v_index in reverse length(v_digits)-1..1 loop
  v_sum:=v_sum+substring(v_digits from v_index for 1)::integer*v_weight;
  v_weight:=case when v_weight=3 then 1 else 3 end;
 end loop;
 return ((10-(v_sum%10))%10)=right(v_digits,1)::integer;
end; $$;
revoke all on function private.is_valid_gtin(text) from public,anon;
grant execute on function private.is_valid_gtin(text) to authenticated;

create or replace function public.review_lokli_catalog_import_row(p_row_id uuid,p_decision text,p_review_note text default null)
returns table(result_status text,product_id uuid,sku_id uuid,result_message text)
language plpgsql security invoker set search_path=''
as $$
declare
 v_row public.product_catalog_import_rows%rowtype; v_batch public.product_catalog_import_batches%rowtype;
 v_product public.products%rowtype; v_sku public.product_skus%rowtype; v_barcode text; v_sku_code text;
 v_match_sku_id uuid; v_match_product_id uuid;
begin
 if not private.is_platform_admin() then raise exception 'Platform admin access required' using errcode='42501'; end if;
 if p_decision not in ('approve','reject') then raise exception 'Decision must be approve or reject'; end if;
 select * into v_row from public.product_catalog_import_rows where id=p_row_id for update;
 if not found then raise exception 'Import row not found'; end if;
 select * into v_batch from public.product_catalog_import_batches where id=v_row.batch_id;
 if not found then raise exception 'Import batch not found'; end if;
 if p_decision='reject' then
  update public.product_catalog_import_rows set validation_status='rejected',reviewed_by=auth.uid(),reviewed_at=now(),
   validation_errors=coalesce(validation_errors,'[]'::jsonb)||jsonb_build_array(coalesce(nullif(btrim(p_review_note),''),'Rejected by Lokli admin')),updated_at=now()
   where id=p_row_id;
  return query select 'rejected'::text,null::uuid,null::uuid,'Record rejected; shared master unchanged'::text; return;
 end if;
 if v_row.validation_status not in ('valid','needs_review','pending') then raise exception 'Only pending or reviewable rows can be approved'; end if;
 if v_batch.terms_reviewed_at is null or v_batch.share_alike_required then
  raise exception 'Source terms are not cleared for Lokli shared master. Share-alike sources require separate legal/data architecture review.';
 end if;
 if nullif(btrim(v_row.product_title),'') is null or nullif(btrim(v_row.brand_name),'') is null
  or nullif(btrim(v_row.pack_size_label),'') is null or coalesce(v_row.mrp_paise,0)<=0
  or nullif(btrim(v_row.quantity_unit),'') is null or coalesce(v_row.pack_quantity,0)<=0 or v_row.category_id is null then
  raise exception 'Product title, brand, pack label, positive MRP, unit, pack quantity and category are mandatory';
 end if;
 v_barcode:=nullif(regexp_replace(coalesce(v_row.barcode,''),'[^0-9]','','g'),'');
 if v_barcode is not null and not private.is_valid_gtin(v_row.barcode) then
  update public.product_catalog_import_rows set validation_status='needs_review',
   validation_errors=coalesce(validation_errors,'[]'::jsonb)||jsonb_build_array('GTIN check digit is invalid; verify barcode from physical pack'),
   reviewed_by=auth.uid(),reviewed_at=now(),updated_at=now() where id=p_row_id;
  return query select 'needs_review'::text,null::uuid,null::uuid,'Invalid GTIN check digit; no master changes made'::text; return;
 end if;
 if jsonb_typeof(coalesce(v_row.validation_errors,'[]'::jsonb))='array' and jsonb_array_length(coalesce(v_row.validation_errors,'[]'::jsonb))>0 then
  raise exception 'Resolve validation errors before approval';
 end if;
 if v_barcode is not null then
  select ps.* into v_sku from public.product_skus ps join public.products p on p.id=ps.product_id
   where regexp_replace(coalesce(ps.barcode,''),'[^0-9]','','g')=v_barcode
   order by ((ps.status='active') and (p.status='active')) desc,ps.created_at limit 1;
  if found then
   select * into v_product from public.products where id=v_sku.product_id;
   if lower(btrim(v_product.title))<>lower(btrim(v_row.product_title))
    or lower(btrim(coalesce(v_product.brand_name,'')))<>lower(btrim(coalesce(v_row.brand_name,'')))
    or lower(btrim(coalesce(v_sku.pack_size_label,'')))<>lower(btrim(coalesce(v_row.pack_size_label,''))) then
    update public.product_catalog_import_rows set validation_status='needs_review',
     validation_errors=coalesce(validation_errors,'[]'::jsonb)||jsonb_build_array('Barcode exists but title, brand or pack differs; manual identity check required'),
     reviewed_by=auth.uid(),reviewed_at=now(),updated_at=now() where id=p_row_id;
    return query select 'needs_review'::text,null::uuid,null::uuid,'Barcode conflict; no master changes made'::text; return;
   end if;
   if coalesce(v_product.status,'')<>'active' or coalesce(v_sku.status,'')<>'active' then
    update public.product_catalog_import_rows set validation_status='needs_review',
     validation_errors=coalesce(validation_errors,'[]'::jsonb)||jsonb_build_array('Matching product or SKU is inactive; resolve existing record instead of creating duplicate'),
     reviewed_by=auth.uid(),reviewed_at=now(),updated_at=now() where id=p_row_id;
    return query select 'needs_review'::text,null::uuid,null::uuid,'Inactive barcode match requires manual resolution; no master changes made'::text; return;
   end if;
   update public.product_catalog_import_rows set validation_status='approved',approved_product_id=v_product.id,approved_sku_id=v_sku.id,
    reviewed_by=auth.uid(),reviewed_at=now(),updated_at=now() where id=p_row_id;
   insert into public.product_catalog_provenance(product_id,sku_id,import_row_id,source_name,source_url,source_terms_url,source_record_key,data_license,attribution_text,share_alike_required,snapshot_date,created_by)
   values(v_product.id,v_sku.id,p_row_id,v_batch.source_name,v_batch.source_url,v_batch.source_terms_url,v_row.source_record_key,v_row.data_license,v_batch.attribution_text,v_batch.share_alike_required,v_batch.snapshot_date,auth.uid());
   return query select 'approved'::text,v_product.id,v_sku.id,'Matched active product and SKU; master data not overwritten'::text; return;
  end if;
 end if;
 select p.id,ps.id into v_match_product_id,v_match_sku_id from public.products p join public.product_skus ps on ps.product_id=p.id
  where lower(btrim(p.title))=lower(btrim(v_row.product_title))
   and lower(btrim(coalesce(p.brand_name,'')))=lower(btrim(coalesce(v_row.brand_name,'')))
   and lower(btrim(coalesce(ps.pack_size_label,'')))=lower(btrim(coalesce(v_row.pack_size_label,'')))
  order by ((ps.status='active') and (p.status='active')) desc,p.created_at limit 1;
 if found then
  select * into v_product from public.products where id=v_match_product_id;
  select * into v_sku from public.product_skus where id=v_match_sku_id;
  if coalesce(v_product.status,'')<>'active' or coalesce(v_sku.status,'')<>'active' then
   update public.product_catalog_import_rows set validation_status='needs_review',
    validation_errors=coalesce(validation_errors,'[]'::jsonb)||jsonb_build_array('Exact product/pack match is inactive; resolve existing record instead of creating duplicate'),
    reviewed_by=auth.uid(),reviewed_at=now(),updated_at=now() where id=p_row_id;
   return query select 'needs_review'::text,null::uuid,null::uuid,'Inactive exact match requires manual resolution; no master changes made'::text; return;
  end if;
  update public.product_catalog_import_rows set validation_status='approved',approved_product_id=v_product.id,approved_sku_id=v_sku.id,
   reviewed_by=auth.uid(),reviewed_at=now(),updated_at=now() where id=p_row_id;
  insert into public.product_catalog_provenance(product_id,sku_id,import_row_id,source_name,source_url,source_terms_url,source_record_key,data_license,attribution_text,share_alike_required,snapshot_date,created_by)
  values(v_product.id,v_sku.id,p_row_id,v_batch.source_name,v_batch.source_url,v_batch.source_terms_url,v_row.source_record_key,v_row.data_license,v_batch.attribution_text,v_batch.share_alike_required,v_batch.snapshot_date,auth.uid());
  return query select 'approved'::text,v_product.id,v_sku.id,'Matched active product by brand, title and pack; master data not overwritten'::text; return;
 end if;
 insert into public.products(category_id,title,brand_name,description,image_path,status)
 values(v_row.category_id,btrim(v_row.product_title),btrim(v_row.brand_name),null,null,'active') returning * into v_product;
 v_sku_code:='LOKLI-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,12));
 insert into public.product_skus(product_id,sku_code,barcode,pack_size_label,quantity_unit,pack_quantity,mrp_paise,gst_rate,hsn_code,status)
 values(v_product.id,v_sku_code,v_barcode,btrim(v_row.pack_size_label),lower(btrim(v_row.quantity_unit)),v_row.pack_quantity,v_row.mrp_paise,coalesce(v_row.gst_rate,0),v_row.hsn_code,'active')
 returning * into v_sku;
 insert into public.product_catalog_provenance(product_id,sku_id,import_row_id,source_name,source_url,source_terms_url,source_record_key,data_license,attribution_text,share_alike_required,snapshot_date,created_by)
 values(v_product.id,v_sku.id,p_row_id,v_batch.source_name,v_batch.source_url,v_batch.source_terms_url,v_row.source_record_key,v_row.data_license,v_batch.attribution_text,v_batch.share_alike_required,v_batch.snapshot_date,auth.uid());
 update public.product_catalog_import_rows set validation_status='approved',approved_product_id=v_product.id,approved_sku_id=v_sku.id,
  reviewed_by=auth.uid(),reviewed_at=now(),updated_at=now() where id=p_row_id;
 return query select 'approved'::text,v_product.id,v_sku.id,'Product and SKU added to shared master'::text;
end; $$;
revoke all on function public.review_lokli_catalog_import_row(uuid,text,text) from public;
grant execute on function public.review_lokli_catalog_import_row(uuid,text,text) to authenticated;
 then return false; end if;
 if length(v_digits) not in (8,12,13,14) then return false; end if;
 for v_index in reverse length(v_digits)-1..1 loop
  v_sum:=v_sum+substring(v_digits from v_index for 1)::integer*v_weight;
  v_weight:=case when v_weight=3 then 1 else 3 end;
 end loop;
 return ((10-(v_sum%10))%10)=right(v_digits,1)::integer;
end; $$;
revoke all on function private.is_valid_gtin(text) from public,anon,authenticated;

create or replace function public.review_lokli_catalog_import_row(p_row_id uuid,p_decision text,p_review_note text default null)
returns table(result_status text,product_id uuid,sku_id uuid,result_message text)
language plpgsql security invoker set search_path=''
as $$
declare
 v_row public.product_catalog_import_rows%rowtype; v_batch public.product_catalog_import_batches%rowtype;
 v_product public.products%rowtype; v_sku public.product_skus%rowtype; v_barcode text; v_sku_code text;
 v_match_sku_id uuid; v_match_product_id uuid;
begin
 if not private.is_platform_admin() then raise exception 'Platform admin access required' using errcode='42501'; end if;
 if p_decision not in ('approve','reject') then raise exception 'Decision must be approve or reject'; end if;
 select * into v_row from public.product_catalog_import_rows where id=p_row_id for update;
 if not found then raise exception 'Import row not found'; end if;
 select * into v_batch from public.product_catalog_import_batches where id=v_row.batch_id;
 if not found then raise exception 'Import batch not found'; end if;
 if p_decision='reject' then
  update public.product_catalog_import_rows set validation_status='rejected',reviewed_by=auth.uid(),reviewed_at=now(),
   validation_errors=coalesce(validation_errors,'[]'::jsonb)||jsonb_build_array(coalesce(nullif(btrim(p_review_note),''),'Rejected by Lokli admin')),updated_at=now()
   where id=p_row_id;
  return query select 'rejected'::text,null::uuid,null::uuid,'Record rejected; shared master unchanged'::text; return;
 end if;
 if v_row.validation_status not in ('valid','needs_review','pending') then raise exception 'Only pending or reviewable rows can be approved'; end if;
 if v_batch.terms_reviewed_at is null or v_batch.share_alike_required then
  raise exception 'Source terms are not cleared for Lokli shared master. Share-alike sources require separate legal/data architecture review.';
 end if;
 if nullif(btrim(v_row.product_title),'') is null or nullif(btrim(v_row.brand_name),'') is null
  or nullif(btrim(v_row.pack_size_label),'') is null or coalesce(v_row.mrp_paise,0)<=0
  or nullif(btrim(v_row.quantity_unit),'') is null or coalesce(v_row.pack_quantity,0)<=0 or v_row.category_id is null then
  raise exception 'Product title, brand, pack label, positive MRP, unit, pack quantity and category are mandatory';
 end if;
 v_barcode:=nullif(regexp_replace(coalesce(v_row.barcode,''),'[^0-9]','','g'),'');
 if v_barcode is not null and not private.is_valid_gtin(v_barcode) then
  update public.product_catalog_import_rows set validation_status='needs_review',
   validation_errors=coalesce(validation_errors,'[]'::jsonb)||jsonb_build_array('GTIN check digit is invalid; verify barcode from physical pack'),
   reviewed_by=auth.uid(),reviewed_at=now(),updated_at=now() where id=p_row_id;
  return query select 'needs_review'::text,null::uuid,null::uuid,'Invalid GTIN check digit; no master changes made'::text; return;
 end if;
 if jsonb_typeof(coalesce(v_row.validation_errors,'[]'::jsonb))='array' and jsonb_array_length(coalesce(v_row.validation_errors,'[]'::jsonb))>0 then
  raise exception 'Resolve validation errors before approval';
 end if;
 if v_barcode is not null then
  select ps.* into v_sku from public.product_skus ps join public.products p on p.id=ps.product_id
   where regexp_replace(coalesce(ps.barcode,''),'[^0-9]','','g')=v_barcode
   order by ((ps.status='active') and (p.status='active')) desc,ps.created_at limit 1;
  if found then
   select * into v_product from public.products where id=v_sku.product_id;
   if lower(btrim(v_product.title))<>lower(btrim(v_row.product_title))
    or lower(btrim(coalesce(v_product.brand_name,'')))<>lower(btrim(coalesce(v_row.brand_name,'')))
    or lower(btrim(coalesce(v_sku.pack_size_label,'')))<>lower(btrim(coalesce(v_row.pack_size_label,''))) then
    update public.product_catalog_import_rows set validation_status='needs_review',
     validation_errors=coalesce(validation_errors,'[]'::jsonb)||jsonb_build_array('Barcode exists but title, brand or pack differs; manual identity check required'),
     reviewed_by=auth.uid(),reviewed_at=now(),updated_at=now() where id=p_row_id;
    return query select 'needs_review'::text,null::uuid,null::uuid,'Barcode conflict; no master changes made'::text; return;
   end if;
   if coalesce(v_product.status,'')<>'active' or coalesce(v_sku.status,'')<>'active' then
    update public.product_catalog_import_rows set validation_status='needs_review',
     validation_errors=coalesce(validation_errors,'[]'::jsonb)||jsonb_build_array('Matching product or SKU is inactive; resolve existing record instead of creating duplicate'),
     reviewed_by=auth.uid(),reviewed_at=now(),updated_at=now() where id=p_row_id;
    return query select 'needs_review'::text,null::uuid,null::uuid,'Inactive barcode match requires manual resolution; no master changes made'::text; return;
   end if;
   update public.product_catalog_import_rows set validation_status='approved',approved_product_id=v_product.id,approved_sku_id=v_sku.id,
    reviewed_by=auth.uid(),reviewed_at=now(),updated_at=now() where id=p_row_id;
   insert into public.product_catalog_provenance(product_id,sku_id,import_row_id,source_name,source_url,source_terms_url,source_record_key,data_license,attribution_text,share_alike_required,snapshot_date,created_by)
   values(v_product.id,v_sku.id,p_row_id,v_batch.source_name,v_batch.source_url,v_batch.source_terms_url,v_row.source_record_key,v_row.data_license,v_batch.attribution_text,v_batch.share_alike_required,v_batch.snapshot_date,auth.uid());
   return query select 'approved'::text,v_product.id,v_sku.id,'Matched active product and SKU; master data not overwritten'::text; return;
  end if;
 end if;
 select p.id,ps.id into v_match_product_id,v_match_sku_id from public.products p join public.product_skus ps on ps.product_id=p.id
  where lower(btrim(p.title))=lower(btrim(v_row.product_title))
   and lower(btrim(coalesce(p.brand_name,'')))=lower(btrim(coalesce(v_row.brand_name,'')))
   and lower(btrim(coalesce(ps.pack_size_label,'')))=lower(btrim(coalesce(v_row.pack_size_label,'')))
  order by ((ps.status='active') and (p.status='active')) desc,p.created_at limit 1;
 if found then
  select * into v_product from public.products where id=v_match_product_id;
  select * into v_sku from public.product_skus where id=v_match_sku_id;
  if coalesce(v_product.status,'')<>'active' or coalesce(v_sku.status,'')<>'active' then
   update public.product_catalog_import_rows set validation_status='needs_review',
    validation_errors=coalesce(validation_errors,'[]'::jsonb)||jsonb_build_array('Exact product/pack match is inactive; resolve existing record instead of creating duplicate'),
    reviewed_by=auth.uid(),reviewed_at=now(),updated_at=now() where id=p_row_id;
   return query select 'needs_review'::text,null::uuid,null::uuid,'Inactive exact match requires manual resolution; no master changes made'::text; return;
  end if;
  update public.product_catalog_import_rows set validation_status='approved',approved_product_id=v_product.id,approved_sku_id=v_sku.id,
   reviewed_by=auth.uid(),reviewed_at=now(),updated_at=now() where id=p_row_id;
  insert into public.product_catalog_provenance(product_id,sku_id,import_row_id,source_name,source_url,source_terms_url,source_record_key,data_license,attribution_text,share_alike_required,snapshot_date,created_by)
  values(v_product.id,v_sku.id,p_row_id,v_batch.source_name,v_batch.source_url,v_batch.source_terms_url,v_row.source_record_key,v_row.data_license,v_batch.attribution_text,v_batch.share_alike_required,v_batch.snapshot_date,auth.uid());
  return query select 'approved'::text,v_product.id,v_sku.id,'Matched active product by brand, title and pack; master data not overwritten'::text; return;
 end if;
 insert into public.products(category_id,title,brand_name,description,image_path,status)
 values(v_row.category_id,btrim(v_row.product_title),btrim(v_row.brand_name),null,null,'active') returning * into v_product;
 v_sku_code:='LOKLI-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,12));
 insert into public.product_skus(product_id,sku_code,barcode,pack_size_label,quantity_unit,pack_quantity,mrp_paise,gst_rate,hsn_code,status)
 values(v_product.id,v_sku_code,v_barcode,btrim(v_row.pack_size_label),lower(btrim(v_row.quantity_unit)),v_row.pack_quantity,v_row.mrp_paise,coalesce(v_row.gst_rate,0),v_row.hsn_code,'active')
 returning * into v_sku;
 insert into public.product_catalog_provenance(product_id,sku_id,import_row_id,source_name,source_url,source_terms_url,source_record_key,data_license,attribution_text,share_alike_required,snapshot_date,created_by)
 values(v_product.id,v_sku.id,p_row_id,v_batch.source_name,v_batch.source_url,v_batch.source_terms_url,v_row.source_record_key,v_row.data_license,v_batch.attribution_text,v_batch.share_alike_required,v_batch.snapshot_date,auth.uid());
 update public.product_catalog_import_rows set validation_status='approved',approved_product_id=v_product.id,approved_sku_id=v_sku.id,
  reviewed_by=auth.uid(),reviewed_at=now(),updated_at=now() where id=p_row_id;
 return query select 'approved'::text,v_product.id,v_sku.id,'Product and SKU added to shared master'::text;
end; $$;
revoke all on function public.review_lokli_catalog_import_row(uuid,text,text) from public;
grant execute on function public.review_lokli_catalog_import_row(uuid,text,text) to authenticated;
