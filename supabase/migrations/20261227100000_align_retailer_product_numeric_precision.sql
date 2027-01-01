-- Align remaining retailer product metadata precision with Production.
-- Numeric widening is non-destructive; the existing GST range check remains authoritative.
do $migration$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='product_skus'
      and column_name='gst_rate' and numeric_precision is not null
  ) then
    alter table public.product_skus
      alter column gst_rate type numeric using gst_rate::numeric;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid='public.product_catalog_submissions'::regclass
      and conname='product_catalog_submissions_supplier_product_role_check'
      and position('supplier_product_role IS NULL' in pg_get_constraintdef(oid)) > 0
      and convalidated
  ) then
    alter table public.product_catalog_submissions
      drop constraint if exists product_catalog_submissions_supplier_product_role_check;

    alter table public.product_catalog_submissions
      add constraint product_catalog_submissions_supplier_product_role_check
      check (
        supplier_product_role is null
        or supplier_product_role = any (
          array['brand_owner','authorized_distributor','local_manufacturer','wholesaler']::text[]
        )
      ) not valid;

    alter table public.product_catalog_submissions
      validate constraint product_catalog_submissions_supplier_product_role_check;
  end if;
end
$migration$;
