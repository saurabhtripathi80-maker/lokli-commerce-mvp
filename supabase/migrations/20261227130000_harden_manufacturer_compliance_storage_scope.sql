-- Harden manufacturer compliance evidence storage to organisation-scoped paths.
-- Only Company Admins with the matching permission can upload, read or clean up
-- files belonging to an existing manufacturer organisation.
drop policy if exists manufacturer_compliance_admin_upload on storage.objects;
create policy manufacturer_compliance_admin_upload
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'manufacturer-compliance-documents'
  and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  and exists (
    select 1
    from private.manufacturer_profiles mp
    join private.company_admin_grants g on g.user_id = (select auth.uid())
    where mp.organization_id::text = (storage.foldername(name))[1]
      and g.grant_status = 'active'
      and g.revoked_at is null
      and (g.staff_role = 'super_admin' or g.permissions @> array['platform.manage']::text[])
  )
);

drop policy if exists manufacturer_compliance_admin_read on storage.objects;
create policy manufacturer_compliance_admin_read
on storage.objects
for select
to authenticated
using (
  bucket_id = 'manufacturer-compliance-documents'
  and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  and exists (
    select 1
    from private.manufacturer_profiles mp
    join private.company_admin_grants g on g.user_id = (select auth.uid())
    where mp.organization_id::text = (storage.foldername(name))[1]
      and g.grant_status = 'active'
      and g.revoked_at is null
      and (g.staff_role = 'super_admin' or g.permissions @> array['platform.read']::text[])
  )
);

drop policy if exists manufacturer_compliance_admin_delete on storage.objects;
create policy manufacturer_compliance_admin_delete
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'manufacturer-compliance-documents'
  and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  and exists (
    select 1
    from private.manufacturer_profiles mp
    join private.company_admin_grants g on g.user_id = (select auth.uid())
    where mp.organization_id::text = (storage.foldername(name))[1]
      and g.grant_status = 'active'
      and g.revoked_at is null
      and (g.staff_role = 'super_admin' or g.permissions @> array['platform.manage']::text[])
  )
);
