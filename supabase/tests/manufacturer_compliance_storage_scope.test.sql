begin;
select plan(4);

select ok(
  exists(
    select 1 from pg_policies
    where schemaname='storage' and tablename='objects'
      and policyname='manufacturer_compliance_admin_upload'
      and with_check like '%manufacturer_profiles%'
      and with_check like '%platform.manage%'
      and with_check like '%revoked_at%'
  ),
  'Manufacturer certificate uploads are restricted to existing manufacturer folders and active Admin managers'
);

select ok(
  exists(
    select 1 from pg_policies
    where schemaname='storage' and tablename='objects'
      and policyname='manufacturer_compliance_admin_read'
      and qual like '%manufacturer_profiles%'
      and qual like '%platform.read%'
      and qual like '%revoked_at%'
  ),
  'Manufacturer certificate reads are restricted to existing manufacturer folders and active Admin readers'
);

select ok(
  exists(
    select 1 from pg_policies
    where schemaname='storage' and tablename='objects'
      and policyname='manufacturer_compliance_admin_delete'
      and qual like '%manufacturer_profiles%'
      and qual like '%platform.manage%'
      and qual like '%revoked_at%'
  ),
  'Only active Admin managers can clean up manufacturer compliance objects'
);

select ok(
  exists(
    select 1 from storage.buckets
    where id='manufacturer-compliance-documents'
      and public=false
      and file_size_limit=10485760
      and allowed_mime_types @> array['application/pdf','image/jpeg','image/png','image/webp']
  ),
  'Manufacturer compliance evidence remains private with a 10 MB allow-listed file policy'
);

select * from finish();
rollback;
