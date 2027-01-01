-- Allow a supplier organisation member or authorised Company Admin to remove
-- an onboarding document object from its own organisation folder. This supports
-- cleanup when the subsequent metadata insert fails; it does not grant broad bucket deletion.
create policy supplier_onboarding_storage_delete
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'supplier-onboarding-documents'
  and (
    exists (
      select 1
      from public.organization_memberships m
      where m.organization_id::text = (storage.foldername(name))[1]
        and m.user_id = (select auth.uid())
        and m.status = 'active'
    )
    or private.has_platform_dispute_permission(
      (select auth.uid()),
      'platform.supplier.manage'
    )
  )
);