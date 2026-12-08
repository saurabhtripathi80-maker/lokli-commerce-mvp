drop policy if exists products_platform_admin_insert on public.products;
create policy products_platform_admin_insert on public.products for insert to authenticated with check(private.is_platform_admin());
drop policy if exists products_platform_admin_update on public.products;
create policy products_platform_admin_update on public.products for update to authenticated using(private.is_platform_admin()) with check(private.is_platform_admin());
drop policy if exists product_skus_platform_admin_insert on public.product_skus;
create policy product_skus_platform_admin_insert on public.product_skus for insert to authenticated with check(private.is_platform_admin());
drop policy if exists product_skus_platform_admin_update on public.product_skus;
create policy product_skus_platform_admin_update on public.product_skus for update to authenticated using(private.is_platform_admin()) with check(private.is_platform_admin());
grant insert,update on public.products to authenticated;
grant insert,update on public.product_skus to authenticated;

create or replace function public.review_lokli_product_submission(p_submission_id uuid,p_decision text,p_review_note text default null,p_master_image_path text default null)
returns jsonb language plpgsql security invoker set search_path=''
as $$
declare v_submission public.product_catalog_submissions%rowtype;v_product_id uuid;v_sku_id uuid;
begin
 if(select auth.uid()) is null or not private.is_platform_admin() then raise exception 'Platform admin access required' using errcode='42501';end if;
 if p_decision not in('approve','reject','needs_info') then raise exception 'Invalid review decision' using errcode='22023';end if;
 select * into v_submission from public.product_catalog_submissions where id=p_submission_id for update;
 if not found then raise exception 'Product submission not found' using errcode='P0002';end if;
 if v_submission.status not in('pending','needs_info') then raise exception 'This submission has already been reviewed' using errcode='55000';end if;
 if p_decision='approve' then
  if p_master_image_path is null or p_master_image_path not like 'master/%' then raise exception 'An approved master image is required' using errcode='22023';end if;
  if v_submission.barcode is not null then
   select ps.id,ps.product_id into v_sku_id,v_product_id from public.product_skus ps join public.products p on p.id=ps.product_id where ps.barcode=v_submission.barcode order by ps.created_at limit 1;
  end if;
  if v_sku_id is null then
   select ps.id,p.id into v_sku_id,v_product_id from public.product_skus ps join public.products p on p.id=ps.product_id
   where lower(btrim(p.title))=lower(btrim(v_submission.product_title)) and lower(btrim(coalesce(p.brand_name,'')))=lower(btrim(v_submission.brand_name))
    and lower(btrim(coalesce(ps.pack_size_label,'')))=lower(btrim(v_submission.pack_size_label)) order by ps.created_at limit 1;
  end if;
  if v_product_id is null then
   insert into public.products(title,brand_name,description,image_path,status) values(btrim(v_submission.product_title),btrim(v_submission.brand_name),nullif(btrim(v_submission.description),''),p_master_image_path,'active') returning id into v_product_id;
   insert into public.product_skus(product_id,sku_code,barcode,pack_size_label,quantity_unit,pack_quantity,mrp_paise,gst_rate,hsn_code,status)
   values(v_product_id,'LKL-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,12)),nullif(btrim(v_submission.barcode),''),btrim(v_submission.pack_size_label),'piece',1,v_submission.mrp_paise,v_submission.gst_rate,nullif(btrim(v_submission.hsn_code),''),'active') returning id into v_sku_id;
  else
   update public.products set image_path=coalesce(image_path,p_master_image_path),updated_at=now() where id=v_product_id;
  end if;
  update public.product_catalog_submissions set status='approved',approved_product_id=v_product_id,approved_sku_id=v_sku_id,review_note=nullif(btrim(p_review_note),''),reviewed_by=(select auth.uid()),reviewed_at=now(),updated_at=now() where id=p_submission_id;
 else
  update public.product_catalog_submissions set status=p_decision,review_note=nullif(btrim(p_review_note),''),reviewed_by=(select auth.uid()),reviewed_at=now(),updated_at=now() where id=p_submission_id;
 end if;
 return jsonb_build_object('submission_id',p_submission_id,'status',p_decision,'product_id',v_product_id,'sku_id',v_sku_id);
end;$$;
revoke all on function public.review_lokli_product_submission(uuid,text,text,text) from public;
grant execute on function public.review_lokli_product_submission(uuid,text,text,text) to authenticated;
create or replace function public.is_lokli_platform_admin() returns boolean language sql stable security invoker set search_path='' as $$ select private.is_platform_admin(); $$;
revoke all on function public.is_lokli_platform_admin() from public;
grant execute on function public.is_lokli_platform_admin() to authenticated;