begin;

select plan(12);

select ok(
  (select numeric_precision is null and numeric_scale is null
   from information_schema.columns
   where table_schema='public' and table_name='product_skus' and column_name='pack_quantity'),
  'SKU pack quantity uses unconstrained numeric precision'
);

select ok(
  (select numeric_precision is null and numeric_scale is null
   from information_schema.columns
   where table_schema='public' and table_name='product_skus' and column_name='gst_rate'),
  'SKU GST rate uses unconstrained numeric precision'
);

select ok(
  (select numeric_precision is null and numeric_scale is null
   from information_schema.columns
   where table_schema='public' and table_name='stores' and column_name='latitude'),
  'store latitude uses unconstrained numeric precision'
);

select ok(
  (select numeric_precision is null and numeric_scale is null
   from information_schema.columns
   where table_schema='public' and table_name='stores' and column_name='longitude'),
  'store longitude uses unconstrained numeric precision'
);

select ok(
  (select numeric_precision is null and numeric_scale is null
   from information_schema.columns
   where table_schema='public' and table_name='stores' and column_name='delivery_radius_km'),
  'store delivery radius uses unconstrained numeric precision'
);

select ok(
  exists (
    select 1 from pg_constraint
    where conrelid='public.product_catalog_submissions'::regclass
      and conname='product_catalog_submissions_submitter_scope_check'
      and convalidated
      and position('submission_source' in pg_get_constraintdef(oid)) > 0
  ),
  'catalogue submissions enforce source-to-organisation/store scope'
);

select ok(
  exists (
    select 1 from pg_constraint
    where conrelid='public.product_catalog_submissions'::regclass
      and conname='product_catalog_submissions_supplier_product_role_check'
      and convalidated
      and position('supplier_product_role IS NULL' in pg_get_constraintdef(oid)) > 0
  ),
  'supplier product role remains optional and constrained when supplied'
);

select ok(
  exists (
    select 1 from pg_constraint
    where conrelid='public.product_skus'::regclass
      and conname='product_skus_hsn_code_check'
      and convalidated
  ),
  'SKU HSN format constraint is validated'
);

select ok(
  exists (
    select 1 from pg_indexes
    where schemaname='public' and tablename='purchase_orders'
      and indexname='purchase_orders_trade_terms_exposure_idx'
  ),
  'purchase orders have the trade-terms exposure index'
);

select ok(
  exists (
    select 1 from pg_index i
    where i.indrelid='public.store_product_offers'::regclass
      and i.indisvalid and i.indisready
      and pg_get_indexdef(i.indexrelid) like '%(store_id, status, available_for_sale)%'
  ),
  'store offer status index includes availability'
);

select is(
  (select count(*)::bigint from public.product_skus
   where hsn_code is not null and btrim(hsn_code) !~ '^[0-9]{4,8}$'),
  0::bigint,
  'existing SKUs satisfy the HSN format guard'
);

select is(
  (select count(*)::bigint from public.product_catalog_submissions
   where not (
     (submission_source='supplier'
       and supplier_organization_id is not null
       and retailer_organization_id is null
       and store_id is null)
     or
     (submission_source='retailer'
       and supplier_organization_id is null
       and retailer_organization_id is not null
       and store_id is not null)
   )),
  0::bigint,
  'existing catalogue submissions satisfy source scope'
);

select * from finish();
rollback;
