drop policy if exists product_catalog_submissions_insert_store_managers on public.product_catalog_submissions;
create policy product_catalog_submissions_insert_store_managers
on public.product_catalog_submissions for insert to authenticated
with check (
 submitted_by=(select auth.uid())
 and private.has_store_permission(store_id,'offers.manage')
 and front_image_path like (select auth.uid())::text||'/%'
 and back_image_path like (select auth.uid())::text||'/%'
 and exists (
  select 1 from public.stores s join public.organizations o on o.id=s.organization_id
  where s.id=product_catalog_submissions.store_id
   and s.organization_id=product_catalog_submissions.retailer_organization_id
   and o.organization_type='retailer' and o.status='active' and s.status='active'
 )
);