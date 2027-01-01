-- Reconcile live Retailer schema drift between lokli-dev and lokli-production.
-- This migration is safe on both environments: already-correct Production objects are
-- detected and left in place; Dev receives the missing guards and indexes.
-- No retailer, customer, order, inventory or procurement rows are inserted or rewritten.

-- Widen Dev's numeric typmods to the unconstrained numeric types already used in Production.
-- Widening removes artificial precision caps and does not round existing values.
do $migration$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='product_skus'
      and column_name='pack_quantity' and numeric_precision is not null
  ) then
    alter table public.product_skus
      alter column pack_quantity type numeric using pack_quantity::numeric;
  end if;

  if exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='stores'
      and column_name='latitude' and numeric_precision is not null
  ) then
    alter table public.stores
      alter column latitude type numeric using latitude::numeric;
  end if;

  if exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='stores'
      and column_name='longitude' and numeric_precision is not null
  ) then
    alter table public.stores
      alter column longitude type numeric using longitude::numeric;
  end if;

  if exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='stores'
      and column_name='delivery_radius_km' and numeric_precision is not null
  ) then
    alter table public.stores
      alter column delivery_radius_km type numeric using delivery_radius_km::numeric;
  end if;
end
$migration$;

-- Require the source type to agree with the submitting organisation/store scope.
-- Existing data was checked before rollout; the constraint is validated immediately.
do $migration$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid='public.product_catalog_submissions'::regclass
      and conname='product_catalog_submissions_submitter_scope_check'
      and position('submission_source' in pg_get_constraintdef(oid)) > 0
  ) then
    alter table public.product_catalog_submissions
      drop constraint if exists product_catalog_submissions_submitter_scope_check;

    alter table public.product_catalog_submissions
      add constraint product_catalog_submissions_submitter_scope_check
      check (
        (submission_source='supplier'
          and supplier_organization_id is not null
          and retailer_organization_id is null
          and store_id is null)
        or
        (submission_source='retailer'
          and supplier_organization_id is null
          and retailer_organization_id is not null
          and store_id is not null)
      ) not valid;

    alter table public.product_catalog_submissions
      validate constraint product_catalog_submissions_submitter_scope_check;
  end if;
end
$migration$;

-- Match Production's validated HSN guard while preserving the existing Dev guard.
do $migration$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid='public.product_skus'::regclass
      and conname='product_skus_hsn_code_check'
      and convalidated
  ) then
    alter table public.product_skus
      add constraint product_skus_hsn_code_check
      check (hsn_code is null or hsn_code ~ '^[0-9]{4,8}$') not valid;

    alter table public.product_skus
      validate constraint product_skus_hsn_code_check;
  end if;
end
$migration$;

-- Restore the missing procurement exposure index where it is absent.
create index if not exists purchase_orders_trade_terms_exposure_idx
  on public.purchase_orders
  using btree (trade_terms_id, supplier_organization_id, buyer_organization_id, status)
  where trade_terms_id is not null;

-- Keep the retailer offer lookup index aligned with the availability filter.
do $migration$
begin
  if not exists (
    select 1
    from pg_index i
    where i.indrelid='public.store_product_offers'::regclass
      and i.indisvalid
      and i.indisready
      and pg_get_indexdef(i.indexrelid) like '%(store_id, status, available_for_sale)%'
  ) then
    drop index if exists public.store_product_offers_store_status_idx;
    create index store_product_offers_store_status_idx
      on public.store_product_offers using btree (store_id, status, available_for_sale);
  end if;
end
$migration$;
