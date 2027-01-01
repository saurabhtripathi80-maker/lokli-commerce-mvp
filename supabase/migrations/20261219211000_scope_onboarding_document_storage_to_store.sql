drop policy if exists retailer_onboarding_documents_upload_owner on storage.objects;
create policy retailer_onboarding_documents_upload_owner on storage.objects
for insert to authenticated
with check (
 bucket_id='retailer-onboarding-documents'
 and array_length(storage.foldername(name),1)=2
 and lower(storage.extension(name)) in ('pdf','jpg','jpeg','png','webp')
 and exists (
  select 1 from public.store_memberships sm
  join public.organization_memberships om on om.organization_id=sm.organization_id and om.user_id=sm.user_id
  where sm.organization_id=(storage.foldername(name))[1]::uuid
   and sm.store_id=(storage.foldername(name))[2]::uuid
   and sm.user_id=(select auth.uid())
   and sm.role='owner' and sm.status='active' and om.status='active'
 )
);
drop policy if exists retailer_onboarding_documents_read_scoped on storage.objects;
create policy retailer_onboarding_documents_read_scoped on storage.objects
for select to authenticated
using (
 bucket_id='retailer-onboarding-documents'
 and array_length(storage.foldername(name),1)=2
 and (
  exists (
   select 1 from public.store_memberships sm
   join public.organization_memberships om on om.organization_id=sm.organization_id and om.user_id=sm.user_id
   where sm.organization_id=(storage.foldername(name))[1]::uuid
    and sm.store_id=(storage.foldername(name))[2]::uuid
    and sm.user_id=(select auth.uid())
    and sm.role in ('owner','admin','manager')
    and sm.status='active' and om.status='active'
  )
  or private.has_platform_dispute_permission((select auth.uid()),'platform.stores.manage')
 )
);
