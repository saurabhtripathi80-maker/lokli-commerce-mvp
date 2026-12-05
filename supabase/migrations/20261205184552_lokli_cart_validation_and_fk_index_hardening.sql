-- Cart validation must inspect store/org rows that are intentionally private to retailers.
-- The function remains private, trigger-only, auth.uid-bound, and has a fixed empty search_path.
create or replace function private.validate_lokli_cart_item_offer()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cart_customer uuid;
begin
  select c.customer_id into v_cart_customer
  from public.carts c
  where c.id = new.cart_id and c.status = 'active';

  if v_cart_customer is null or v_cart_customer <> (select auth.uid()) then
    raise exception 'Cart is not active or not owned by the current customer'
      using errcode = '42501';
  end if;

  if not exists (
    select 1
    from public.store_product_offers o
    join public.stores s on s.id = o.store_id
    join public.organizations org on org.id = s.organization_id
    join public.product_skus sku on sku.id = o.sku_id
    join public.products p on p.id = sku.product_id
    where o.id = new.offer_id
      and o.store_id = new.store_id
      and o.sku_id = new.sku_id
      and o.status = 'published'
      and o.available_for_sale = true
      and s.status = 'active'
      and org.status = 'active'
      and org.organization_type = 'retailer'
      and sku.status = 'active'
      and p.status = 'active'
  ) then
    raise exception 'Offer is not currently available for this store and SKU'
      using errcode = '23514';
  end if;

  return new;
end;
$$;
revoke all on function private.validate_lokli_cart_item_offer() from public, anon, authenticated;

-- Cover all foreign keys reported by the advisor, including the earlier catalogue SKU FK.
create index if not exists cart_items_sku_idx on public.cart_items(sku_id);
create index if not exists store_order_items_offer_idx on public.store_order_items(offer_id);
create index if not exists store_order_items_sku_idx on public.store_order_items(sku_id);
create index if not exists store_order_items_order_store_idx on public.store_order_items(store_order_id, store_id);
create index if not exists store_orders_store_org_idx on public.store_orders(store_id, organization_id);
create index if not exists retailer_assortments_sku_idx on public.retailer_assortments(sku_id);
