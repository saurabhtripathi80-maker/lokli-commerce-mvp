-- Restore dev's high-value lookup indexes and recall idempotency guard in production.
create index if not exists organization_memberships_invited_by_idx
  on public.organization_memberships (invited_by);
create index if not exists organization_memberships_org_role_status_idx
  on public.organization_memberships (organization_id, role, status);
create index if not exists organizations_created_by_idx
  on public.organizations (created_by);
create index if not exists product_categories_parent_idx
  on public.product_categories (parent_id);
create unique index if not exists product_skus_barcode_unique
  on public.product_skus (barcode) where barcode is not null;
create index if not exists retailer_assortments_status_idx
  on public.retailer_assortments (retailer_organization_id, status);
create index if not exists retailer_supplier_relationships_buyer_active_idx
  on public.retailer_supplier_relationships (buyer_organization_id, is_active, updated_at desc);
create index if not exists store_memberships_created_by_idx
  on public.store_memberships (created_by);
create index if not exists store_memberships_org_role_status_idx
  on public.store_memberships (organization_id, role, status);
create index if not exists store_memberships_org_user_idx
  on public.store_memberships (organization_id, user_id);
create index if not exists store_memberships_store_org_idx
  on public.store_memberships (store_id, organization_id);
create index if not exists store_memberships_store_role_status_idx
  on public.store_memberships (store_id, role, status);
create index if not exists store_product_offers_marketplace_idx
  on public.store_product_offers (status, available_for_sale);
create index if not exists store_product_offers_sku_idx
  on public.store_product_offers (sku_id);
create index if not exists stores_created_by_idx
  on public.stores (created_by);

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.supplier_product_recalls'::regclass
      and conname = 'supplier_product_recalls_supplier_organization_id_sku_id_ba_key'
  ) then
    alter table public.supplier_product_recalls
      add constraint supplier_product_recalls_supplier_organization_id_sku_id_ba_key
      unique (supplier_organization_id, sku_id, batch_number, status);
  end if;
end
$$;
