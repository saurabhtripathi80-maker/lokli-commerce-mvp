-- Keep the supplier submission schema reproducible on a fresh migration replay.
alter table public.product_catalog_submissions
  add column if not exists supplier_organization_id uuid references public.organizations(id) on delete restrict,
  add column if not exists manufacturer_name text,
  add column if not exists submission_source text not null default 'retailer',
  add column if not exists supplier_product_role text,
  add column if not exists brand_authorization_reference text,
  add column if not exists ownership_declaration_accepted boolean not null default false;

alter table public.product_catalog_submissions
  alter column retailer_organization_id drop not null,
  alter column store_id drop not null,
  alter column front_image_path drop not null,
  alter column back_image_path drop not null,
  alter column manufacturer_name drop not null;

do $migration$
begin
 if not exists(select 1 from pg_constraint where conrelid='public.product_catalog_submissions'::regclass and conname='product_catalog_submissions_submission_source_check') then
  alter table public.product_catalog_submissions add constraint product_catalog_submissions_submission_source_check check(submission_source in ('retailer','supplier'));
 end if;
 if not exists(select 1 from pg_constraint where conrelid='public.product_catalog_submissions'::regclass and conname='product_catalog_submissions_supplier_product_role_check') then
  alter table public.product_catalog_submissions add constraint product_catalog_submissions_supplier_product_role_check check(supplier_product_role is null or supplier_product_role in ('brand_owner','authorized_distributor','local_manufacturer','wholesaler'));
 end if;
 if not exists(select 1 from pg_constraint where conrelid='public.product_catalog_submissions'::regclass and conname='product_catalog_submissions_submitter_scope_check') then
  alter table public.product_catalog_submissions add constraint product_catalog_submissions_submitter_scope_check check(
   (submission_source='supplier' and supplier_organization_id is not null and retailer_organization_id is null and store_id is null)
   or (submission_source='retailer' and supplier_organization_id is null and retailer_organization_id is not null and store_id is not null)
  );
 end if;
end;
$migration$;

alter table public.product_catalog_submissions
  alter column manufacturer_name drop not null;
drop policy if exists product_catalog_submissions_insert_authorized_business on public.product_catalog_submissions;
create policy product_catalog_submissions_insert_authorized_business
on public.product_catalog_submissions for insert to authenticated
with check (
 submitted_by=(select auth.uid()) and (
  (submission_source='retailer' and supplier_organization_id is null and retailer_organization_id is not null and store_id is not null
   and private.has_store_permission(store_id,'offers.manage')
   and front_image_path like ((select auth.uid())::text||'/%')
   and back_image_path like ((select auth.uid())::text||'/%')
   and exists(select 1 from public.stores s join public.organizations o on o.id=s.organization_id
    where s.id=product_catalog_submissions.store_id and s.organization_id=product_catalog_submissions.retailer_organization_id
     and s.status='active' and o.organization_type='retailer' and o.status='active'))
  or
  (submission_source='supplier' and supplier_organization_id is not null and retailer_organization_id is null and store_id is null
   and supplier_product_role is not null
   and (manufacturer_name is null or length(btrim(manufacturer_name))>=2)
   and (front_image_path is null or front_image_path like ((select auth.uid())::text||'/%'))
   and (back_image_path is null or back_image_path like ((select auth.uid())::text||'/%'))
   and exists(select 1 from public.organizations o join public.organization_memberships m on m.organization_id=o.id
    where o.id=product_catalog_submissions.supplier_organization_id and o.organization_type='supplier'
     and (o.status='active' or (o.status='pending' and public.lokli_supplier_test_mode_enabled()))
     and m.user_id=(select auth.uid()) and m.status='active' and m.role=any(array['owner','admin','manager'])))
 )
);

create or replace function private.create_lokli_supplier_group_buy_campaign(
 p_supplier_organization_id uuid,p_title text,p_description text,
 p_starts_at timestamptz,p_ends_at timestamptz,p_items jsonb
) returns uuid language plpgsql security definer set search_path=''
as $function$
declare v_campaign_id uuid;v_item jsonb;v_sku uuid;v_supplier_name text;
begin
 if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if not private.is_lokli_org_member(p_supplier_organization_id,'supplier') then raise exception 'Supplier organisation membership required' using errcode='42501'; end if;
 if p_title is null or char_length(btrim(p_title)) not between 3 and 160 or p_ends_at<=coalesce(p_starts_at,now()) or coalesce(jsonb_typeof(p_items),'')<>'array' or jsonb_array_length(p_items)=0 then raise exception 'Valid campaign title, dates and at least one SKU are required'; end if;
 select name into v_supplier_name from public.organizations where id=p_supplier_organization_id and organization_type='supplier';
 if v_supplier_name is null then raise exception 'Supplier organisation not available in the current test mode'; end if;
 insert into public.supplier_group_buy_campaigns(supplier_organization_id,supplier_name,title,description,starts_at,ends_at,status,created_by)
 values(p_supplier_organization_id,v_supplier_name,btrim(p_title),nullif(btrim(p_description),''),coalesce(p_starts_at,now()),p_ends_at,
  case when coalesce(p_starts_at,now())>now() then 'scheduled' else 'active' end,auth.uid()) returning id into v_campaign_id;
 for v_item in select value from jsonb_array_elements(p_items) loop
  v_sku:=(v_item->>'sku_id')::uuid;
  if not exists(select 1 from public.product_skus s join public.products p on p.id=s.product_id where s.id=v_sku and s.status='active' and p.status='active') then
   raise exception 'Supplier campaign SKU must be active in Lokli catalogue'; end if;
  insert into public.supplier_group_buy_items(campaign_id,sku_id,unit_price_paise,minimum_order_quantity,max_quantity_per_mart)
  values(v_campaign_id,v_sku,(v_item->>'unit_price_paise')::bigint,coalesce((v_item->>'minimum_order_quantity')::numeric,1),nullif(v_item->>'max_quantity_per_mart','')::numeric);
 end loop;
 return v_campaign_id;
end;
$function$;
