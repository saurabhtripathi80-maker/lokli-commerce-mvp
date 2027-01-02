-- Allow a retailer to create and keep its own store-owned SKU without first
-- adding that SKU to the shared retailer organization assortment.
-- Master-catalogue SKUs continue to require an active assortment selection.
create or replace function private.validate_store_product_offer()
returns trigger
language plpgsql
set search_path = ''
as $function$
declare
  retailer_org_id uuid;
  org_type text;
  store_status text;
  org_status text;
  assortment_status text;
  sku_owner_store_id uuid;
begin
  select s.organization_id, o.organization_type, s.status, o.status
    into retailer_org_id, org_type, store_status, org_status
  from public.stores s
  join public.organizations o on o.id = s.organization_id
  where s.id = new.store_id;

  if retailer_org_id is null or org_type is distinct from 'retailer' then
    raise exception 'A product offer must belong to a retailer store'
      using errcode = '23514';
  end if;

  select p.owner_store_id
    into sku_owner_store_id
  from public.product_skus ps
  join public.products p on p.id = ps.product_id
  where ps.id = new.sku_id;

  if not found then
    raise exception 'SKU not found' using errcode = '23503';
  end if;

  if sku_owner_store_id is not null then
    if sku_owner_store_id <> new.store_id then
      raise exception 'This retailer-created product belongs to another store'
        using errcode = '42501';
    end if;
    -- The owning store's private SKU is its own assortment; no shared
    -- retailer_assortments row is required for a store-owned product.
  else
    select ra.status
      into assortment_status
    from public.retailer_assortments ra
    where ra.retailer_organization_id = retailer_org_id
      and ra.sku_id = new.sku_id;

    if assortment_status is null or assortment_status = 'removed' then
      raise exception 'The SKU must first be selected in this retailer organization assortment'
        using errcode = '23514';
    end if;
  end if;

  if new.status = 'published' then
    if sku_owner_store_id is null and assortment_status <> 'active' then
      raise exception 'Activate the retailer assortment item before publishing its store offer'
        using errcode = '23514';
    end if;

    if store_status <> 'active' or org_status <> 'active' then
      raise exception 'Only active stores in active retailer organizations can publish offers'
        using errcode = '23514';
    end if;
  end if;

  return new;
end;
$function$;

revoke all on function private.validate_store_product_offer() from public, anon, authenticated;
