create or replace function private.is_platform_admin()
returns boolean language sql stable security definer set search_path = ''
as $$
 select coalesce((select auth.uid()) is not null and exists(
  select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='admin'::public.app_role and p.account_status='active'::public.account_status
 ),false);
$$;
revoke all on function private.is_platform_admin() from public;
grant execute on function private.is_platform_admin() to authenticated;

create table if not exists public.product_catalog_submissions(
 id uuid primary key default gen_random_uuid(),
 retailer_organization_id uuid not null references public.organizations(id) on delete restrict,
 store_id uuid not null references public.stores(id) on delete restrict,
 submitted_by uuid not null references auth.users(id) on delete restrict,
 product_title text not null check(length(btrim(product_title)) between 2 and 180),
 brand_name text not null check(length(btrim(brand_name)) between 2 and 120),
 pack_size_label text not null check(length(btrim(pack_size_label)) between 1 and 80),
 barcode text null check(barcode is null or length(btrim(barcode)) between 8 and 32),
 mrp_paise bigint not null check(mrp_paise>=0),
 gst_rate numeric(5,2) not null default 0 check(gst_rate between 0 and 100),
 hsn_code text null check(hsn_code is null or length(btrim(hsn_code))<=12),
 description text null check(description is null or length(description)<=1200),
 front_image_path text not null,back_image_path text not null,
 status text not null default 'pending' check(status in('pending','needs_info','approved','rejected')),
 review_note text null,reviewed_by uuid null references auth.users(id) on delete set null,
 reviewed_at timestamptz null,approved_product_id uuid null references public.products(id) on delete set null,
 approved_sku_id uuid null references public.product_skus(id) on delete set null,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 constraint product_catalog_submissions_distinct_images check(front_image_path<>back_image_path)
);
create index if not exists product_catalog_submissions_queue_idx on public.product_catalog_submissions(status,created_at desc);
create index if not exists product_catalog_submissions_store_idx on public.product_catalog_submissions(store_id,created_at desc);
alter table public.product_catalog_submissions enable row level security;
revoke all on public.product_catalog_submissions from anon;
grant select,insert on public.product_catalog_submissions to authenticated;
drop policy if exists product_catalog_submissions_select_owner_or_admin on public.product_catalog_submissions;
create policy product_catalog_submissions_select_owner_or_admin on public.product_catalog_submissions for select to authenticated
using(submitted_by=(select auth.uid()) or private.has_store_permission(store_id,'offers.manage') or private.is_platform_admin());
drop policy if exists product_catalog_submissions_insert_store_managers on public.product_catalog_submissions;
create policy product_catalog_submissions_insert_store_managers on public.product_catalog_submissions for insert to authenticated
with check(submitted_by=(select auth.uid()) and private.has_store_permission(store_id,'offers.manage')
 and front_image_path like (select auth.uid())::text||'/%' and back_image_path like (select auth.uid())::text||'/%'
 and exists(select 1 from public.stores s join public.organizations o on o.id=s.organization_id
  where s.id=product_catalog_submissions.store_id and s.organization_id=product_catalog_submissions.retailer_organization_id
  and o.organization_type='retailer' and o.status='active' and s.status='active'));
drop policy if exists product_catalog_submissions_admin_update on public.product_catalog_submissions;
create policy product_catalog_submissions_admin_update on public.product_catalog_submissions for update to authenticated
using(private.is_platform_admin()) with check(private.is_platform_admin());

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('product-submissions','product-submissions',false,5242880,array['image/jpeg','image/png','image/webp','image/avif'])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
drop policy if exists product_submissions_upload_own_folder on storage.objects;
create policy product_submissions_upload_own_folder on storage.objects for insert to authenticated
with check(bucket_id='product-submissions' and (storage.foldername(name))[1]=(select auth.uid())::text and array_length(storage.foldername(name),1)>=3);
drop policy if exists product_submissions_read_own_or_admin on storage.objects;
create policy product_submissions_read_own_or_admin on storage.objects for select to authenticated
using(bucket_id='product-submissions' and ((storage.foldername(name))[1]=(select auth.uid())::text or private.is_platform_admin()));
drop policy if exists product_media_admin_insert on storage.objects;
create policy product_media_admin_insert on storage.objects for insert to authenticated
with check(bucket_id='product-media' and private.is_platform_admin());
drop policy if exists product_media_admin_update on storage.objects;
create policy product_media_admin_update on storage.objects for update to authenticated
using(bucket_id='product-media' and private.is_platform_admin()) with check(bucket_id='product-media' and private.is_platform_admin());

create or replace function public.review_lokli_product_submission(p_submission_id uuid,p_decision text,p_review_note text default null,p_master_image_path text default null)
returns jsonb language plpgsql security definer set search_path=''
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
   select ps.id,ps.product_id into v_sku_id,v_product_id from public.product_skus ps join public.products p on p.id=ps.product_id
   where ps.barcode=v_submission.barcode and ps.status='active' and p.status='active' order by ps.created_at limit 1;
  end if;
  if v_sku_id is null then
   select ps.id,p.id into v_sku_id,v_product_id from public.product_skus ps join public.products p on p.id=ps.product_id
   where lower(btrim(p.title))=lower(btrim(v_submission.product_title))
    and lower(btrim(coalesce(p.brand_name,'')))=lower(btrim(v_submission.brand_name))
    and lower(btrim(coalesce(ps.pack_size_label,'')))=lower(btrim(v_submission.pack_size_label))
    and ps.status='active' and p.status='active' order by ps.created_at limit 1;
  end if;
  if v_product_id is null then
   insert into public.products(title,brand_name,description,image_path,status)
   values(btrim(v_submission.product_title),btrim(v_submission.brand_name),nullif(btrim(v_submission.description),''),p_master_image_path,'active') returning id into v_product_id;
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
create or replace function public.is_lokli_platform_admin() returns boolean language sql stable security definer set search_path='' as $$ select private.is_platform_admin(); $$;
revoke all on function public.is_lokli_platform_admin() from public;
grant execute on function public.is_lokli_platform_admin() to authenticated;
