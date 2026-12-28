-- Fix the outer storage.objects row reference in supplier document policies.
-- The organization lookup must read the object path, not organizations.name.
drop policy if exists supplier_onboarding_storage_insert on storage.objects;
create policy supplier_onboarding_storage_insert on storage.objects
for insert to authenticated
with check (
  bucket_id = 'supplier-onboarding-documents'
  and array_length(storage.foldername(name), 1) = 2
  and lower(storage.extension(name)) = any(array['pdf','jpg','jpeg','png','webp'])
  and exists (
    select 1 from public.organizations o
    where o.id::text = (storage.foldername(objects.name))[1]
      and o.organization_type = 'supplier'
  )
  and (
    exists (
      select 1 from public.organization_memberships m
      where m.organization_id::text = (storage.foldername(objects.name))[1]
        and m.user_id = (select auth.uid())
        and m.status = 'active'
    )
    or private.has_platform_dispute_permission((select auth.uid()), 'platform.supplier.manage')
  )
);

drop policy if exists supplier_onboarding_storage_read on storage.objects;
create policy supplier_onboarding_storage_read on storage.objects
for select to authenticated
using (
  bucket_id = 'supplier-onboarding-documents'
  and array_length(storage.foldername(name), 1) = 2
  and exists (
    select 1 from public.organizations o
    where o.id::text = (storage.foldername(objects.name))[1]
      and o.organization_type = 'supplier'
  )
  and (
    exists (
      select 1 from public.organization_memberships m
      where m.organization_id::text = (storage.foldername(objects.name))[1]
        and m.user_id = (select auth.uid())
        and m.status = 'active'
    )
    or private.has_platform_dispute_permission((select auth.uid()), 'platform.read')
  )
);

drop policy if exists supplier_onboarding_storage_delete on storage.objects;
create policy supplier_onboarding_storage_delete on storage.objects
for delete to authenticated
using (
  bucket_id = 'supplier-onboarding-documents'
  and array_length(storage.foldername(name), 1) = 2
  and exists (
    select 1 from public.organizations o
    where o.id::text = (storage.foldername(objects.name))[1]
      and o.organization_type = 'supplier'
  )
  and (
    exists (
      select 1 from public.organization_memberships m
      where m.organization_id::text = (storage.foldername(objects.name))[1]
        and m.user_id = (select auth.uid())
        and m.status = 'active'
    )
    or private.has_platform_dispute_permission((select auth.uid()), 'platform.supplier.manage')
  )
);
