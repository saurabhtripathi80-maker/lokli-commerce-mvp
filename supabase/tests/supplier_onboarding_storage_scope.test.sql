begin;
select plan(8);

select ok(
  exists(
    select 1 from pg_policies
    where schemaname='storage' and tablename='objects'
      and policyname='supplier_onboarding_storage_insert'
      and roles @> array['authenticated']::name[]
      and with_check like '%organization_type%'
      and with_check like '%supplier%'
      and with_check like '%array_length%'
      and with_check like '%storage.extension%'
  ),
  'Supplier onboarding uploads are restricted to supplier organizations, two-level paths and approved document types'
);

select ok(
  exists(
    select 1 from pg_policies
    where schemaname='storage' and tablename='objects'
      and policyname='supplier_onboarding_storage_read'
      and roles @> array['authenticated']::name[]
      and qual like '%organization_type%'
      and qual like '%supplier%'
      and qual like '%array_length%'
  ),
  'Supplier onboarding reads are scoped to supplier organization folders and authorized members or Admin readers'
);

select ok(
  exists(
    select 1 from pg_policies
    where schemaname='storage' and tablename='objects'
      and policyname='supplier_onboarding_storage_delete'
      and roles @> array['authenticated']::name[]
      and qual like '%organization_type%'
      and qual like '%supplier%'
      and qual like '%array_length%'
  ),
  'Supplier onboarding deletion is scoped to supplier organization folders and authorized members or Admin managers'
);

select ok(
  (
    select count(*) = 3
    from pg_policies
    where schemaname='storage' and tablename='objects'
      and policyname in (
        'supplier_onboarding_storage_insert',
        'supplier_onboarding_storage_read',
        'supplier_onboarding_storage_delete'
      )
      and (coalesce(qual,'') || coalesce(with_check,'')) like '%storage.foldername(objects.name)%'
      and (coalesce(qual,'') || coalesce(with_check,'')) not like '%storage.foldername(o.name)%'
  ),
  'All supplier onboarding storage policies reference the outer storage.objects path, not organizations.name'
);

select ok(
  exists(
    select 1 from storage.buckets
    where id='supplier-onboarding-documents'
      and public=false
      and file_size_limit=10485760
      and allowed_mime_types @> array['application/pdf','image/jpeg','image/png','image/webp']
  ),
  'Supplier onboarding documents remain private with a 10 MB allow-listed file policy'
);

select ok(
  exists(
    select 1 from pg_policies
    where schemaname='public' and tablename='supplier_onboarding_documents'
      and policyname='supplier_documents_member_insert'
      and with_check like '%organization_type%'
      and with_check like '%supplier%'
      and with_check like '%uploaded_by%'
  ),
  'Supplier document metadata inserts require supplier organization scope and the authenticated uploader'
);

select ok(
  array_length(storage.foldername('00000000-0000-0000-0000-000000000001/onboarding/document.pdf'),1)=2
  and (storage.foldername('00000000-0000-0000-0000-000000000001/onboarding/document.pdf'))[1]='00000000-0000-0000-0000-000000000001',
  'Admin supplier document path uses the supplier organization and onboarding folder levels required by storage RLS'
);

select ok(
  array_length(storage.foldername('00000000-0000-0000-0000-000000000001/document.pdf'),1)<>2,
  'Legacy one-level document paths are rejected by the two-level storage path contract'
);

select * from finish();
rollback;
