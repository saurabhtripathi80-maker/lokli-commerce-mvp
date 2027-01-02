drop policy if exists supplier_documents_member_insert on public.supplier_onboarding_documents;
create policy supplier_documents_member_insert on public.supplier_onboarding_documents for insert to authenticated
with check (uploaded_by=(select auth.uid()) and exists(select 1 from public.organizations o where o.id=supplier_organization_id and o.organization_type='supplier') and (
 exists(select 1 from public.organization_memberships m where m.organization_id=supplier_organization_id and m.user_id=(select auth.uid()) and m.status='active')
 or private.has_platform_dispute_permission((select auth.uid()),'platform.supplier.manage')
));
drop policy if exists supplier_onboarding_storage_insert on storage.objects;
create policy supplier_onboarding_storage_insert on storage.objects for insert to authenticated
with check (bucket_id='supplier-onboarding-documents' and (
 exists(select 1 from public.organization_memberships m where m.organization_id::text=(storage.foldername(name))[1] and m.user_id=(select auth.uid()) and m.status='active')
 or private.has_platform_dispute_permission((select auth.uid()),'platform.supplier.manage')
));