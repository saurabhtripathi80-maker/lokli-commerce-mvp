begin;

-- Normalize equivalent constraint names without changing their definitions.
do $$
begin
  if exists (
    select 1 from pg_constraint
    where conrelid='public.store_memberships'::regclass
      and conname='store_memberships_org_user_fk'
  ) and not exists (
    select 1 from pg_constraint
    where conrelid='public.store_memberships'::regclass
      and conname='store_memberships_org_user_fkey'
  ) then
    alter table public.store_memberships
      rename constraint store_memberships_org_user_fk to store_memberships_org_user_fkey;
  end if;

  if exists (
    select 1 from pg_constraint
    where conrelid='public.store_memberships'::regclass
      and conname='store_memberships_store_org_fk'
  ) and not exists (
    select 1 from pg_constraint
    where conrelid='public.store_memberships'::regclass
      and conname='store_memberships_store_org_fkey'
  ) then
    alter table public.store_memberships
      rename constraint store_memberships_store_org_fk to store_memberships_store_org_fkey;
  end if;

  if exists (
    select 1 from pg_constraint
    where conrelid='public.store_product_offers'::regclass
      and conname='store_product_offers_store_id_sku_id_key'
  ) and not exists (
    select 1 from pg_constraint
    where conrelid='public.store_product_offers'::regclass
      and conname='store_product_offers_store_sku_unique'
  ) then
    alter table public.store_product_offers
      rename constraint store_product_offers_store_id_sku_id_key to store_product_offers_store_sku_unique;
  end if;
end
$$;

-- Normalize the equivalent store status index name.
do $$
begin
  if to_regclass('public.stores_organization_status_idx') is not null
     and to_regclass('public.stores_org_status_idx') is null then
    alter index public.stores_organization_status_idx rename to stores_org_status_idx;
  end if;
end
$$;

-- Keep the supplier mapping lookup index aligned with the live Dev definition.
drop index if exists public.supplier_product_catalogue_mappings_supplier_idx;
create index if not exists supplier_product_catalogue_mappings_supplier_idx
  on public.supplier_product_catalogue_mappings
  (supplier_organization_id, status, created_at desc);

-- Ensure both environments have the operational lookup indexes used by procurement,
-- GRN receiving, supplier directory filters and trade-terms queries.
create index if not exists inventory_batches_grn_item_idx
  on public.inventory_batches (goods_receipt_item_id);

create index if not exists supplier_onboarding_details_area_state_idx
  on public.supplier_onboarding_details
  (lower(coalesce(area, city, '')), lower(coalesce(state, '')));

create index if not exists supplier_retailer_trade_terms_pair_idx
  on public.supplier_retailer_trade_terms
  (supplier_organization_id, retailer_organization_id, created_at desc);

create index if not exists supplier_retailer_trade_terms_lookup_idx
  on public.supplier_retailer_trade_terms
  (supplier_organization_id, retailer_organization_id, status, valid_from, valid_until);

create index if not exists supplier_retailer_trade_terms_retailer_idx
  on public.supplier_retailer_trade_terms
  (retailer_organization_id, supplier_organization_id, created_at desc);

commit;
