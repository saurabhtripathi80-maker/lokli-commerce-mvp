-- Lokli Phase 8A: customer multi-store cart and privacy-scoped order foundation.
-- Additive only. No legacy tables or data are modified.

create table public.customer_addresses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  label text not null default 'Home' check (length(btrim(label)) between 1 and 40),
  recipient_name text not null check (length(btrim(recipient_name)) between 1 and 120),
  phone text not null check (phone ~ '^[0-9]{10}$'),
  address_line1 text not null check (length(btrim(address_line1)) between 3 and 240),
  address_line2 text,
  landmark text,
  locality text not null check (length(btrim(locality)) between 2 and 120),
  city text not null check (length(btrim(city)) between 2 and 100),
  state text not null check (length(btrim(state)) between 2 and 100),
  postal_code text not null check (postal_code ~ '^[0-9]{6}$'),
  delivery_instructions text,
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index customer_addresses_one_default_per_user
  on public.customer_addresses(user_id) where is_default;
create index customer_addresses_user_created_idx
  on public.customer_addresses(user_id, created_at desc);

create table public.carts (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'active' check (status in ('active','abandoned','converted')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  expires_at timestamptz
);
create unique index carts_one_active_per_customer on public.carts(customer_id) where status = 'active';
create index carts_customer_status_idx on public.carts(customer_id, status);

create table public.cart_items (
  id uuid primary key default gen_random_uuid(),
  cart_id uuid not null references public.carts(id) on delete cascade,
  store_id uuid not null references public.stores(id) on delete restrict,
  offer_id uuid not null references public.store_product_offers(id) on delete restrict,
  sku_id uuid not null references public.product_skus(id) on delete restrict,
  quantity numeric(14,3) not null check (quantity > 0 and quantity <= 999999),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint cart_items_one_sku_per_store unique(cart_id, store_id, sku_id)
);
create index cart_items_cart_idx on public.cart_items(cart_id);
create index cart_items_store_idx on public.cart_items(store_id);
create index cart_items_offer_idx on public.cart_items(offer_id);

create table public.checkout_groups (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references auth.users(id) on delete restrict,
  checkout_number text not null unique,
  status text not null default 'placed' check (status in ('placed','partially_cancelled','completed','cancelled')),
  payment_status text not null default 'pending' check (payment_status in ('pending','authorized','paid','partially_refunded','refunded','failed','cod_due')),
  currency_code text not null default 'INR' check (currency_code = 'INR'),
  item_subtotal_paise bigint not null default 0 check (item_subtotal_paise >= 0),
  discount_total_paise bigint not null default 0 check (discount_total_paise >= 0),
  delivery_total_paise bigint not null default 0 check (delivery_total_paise >= 0),
  tax_total_paise bigint not null default 0 check (tax_total_paise >= 0),
  grand_total_paise bigint not null default 0 check (grand_total_paise >= 0),
  placed_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index checkout_groups_customer_created_idx on public.checkout_groups(customer_id, created_at desc);

create table public.store_orders (
  id uuid primary key default gen_random_uuid(),
  checkout_group_id uuid not null references public.checkout_groups(id) on delete restrict,
  store_id uuid not null references public.stores(id) on delete restrict,
  organization_id uuid not null references public.organizations(id) on delete restrict,
  customer_id uuid not null references auth.users(id) on delete restrict,
  order_number text not null unique,
  status text not null default 'placed' check (status in ('placed','accepted','preparing','ready_for_dispatch','out_for_delivery','delivered','rejected','cancelled')),
  payment_status text not null default 'pending' check (payment_status in ('pending','authorized','paid','partially_refunded','refunded','failed','cod_due')),
  currency_code text not null default 'INR' check (currency_code = 'INR'),
  item_subtotal_paise bigint not null default 0 check (item_subtotal_paise >= 0),
  discount_total_paise bigint not null default 0 check (discount_total_paise >= 0),
  delivery_fee_paise bigint not null default 0 check (delivery_fee_paise >= 0),
  tax_total_paise bigint not null default 0 check (tax_total_paise >= 0),
  grand_total_paise bigint not null default 0 check (grand_total_paise >= 0),
  delivery_address_snapshot jsonb not null,
  customer_note text,
  accepted_at timestamptz,
  delivered_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint store_orders_store_org_fk foreign key (store_id, organization_id)
    references public.stores(id, organization_id) on delete restrict,
  constraint store_orders_id_store_unique unique (id, store_id)
);
create index store_orders_customer_created_idx on public.store_orders(customer_id, created_at desc);
create index store_orders_store_status_created_idx on public.store_orders(store_id, status, created_at desc);
create index store_orders_org_created_idx on public.store_orders(organization_id, created_at desc);
create index store_orders_checkout_group_idx on public.store_orders(checkout_group_id);

create table public.store_order_items (
  id uuid primary key default gen_random_uuid(),
  store_order_id uuid not null,
  store_id uuid not null references public.stores(id) on delete restrict,
  offer_id uuid references public.store_product_offers(id) on delete set null,
  sku_id uuid references public.product_skus(id) on delete set null,
  product_title_snapshot text not null,
  brand_name_snapshot text,
  sku_code_snapshot text not null,
  barcode_snapshot text,
  pack_size_snapshot text,
  quantity_unit_snapshot text not null,
  gst_rate_snapshot numeric(5,2) not null default 0 check (gst_rate_snapshot >= 0 and gst_rate_snapshot <= 100),
  quantity numeric(14,3) not null check (quantity > 0),
  unit_price_paise bigint not null check (unit_price_paise >= 0),
  discount_paise bigint not null default 0 check (discount_paise >= 0),
  tax_paise bigint not null default 0 check (tax_paise >= 0),
  line_total_paise bigint not null check (line_total_paise >= 0),
  created_at timestamptz not null default now(),
  constraint store_order_items_order_store_fk foreign key (store_order_id, store_id)
    references public.store_orders(id, store_id) on delete restrict
);
create index store_order_items_order_idx on public.store_order_items(store_order_id);
create index store_order_items_store_idx on public.store_order_items(store_id);

create or replace function private.validate_lokli_cart_item_offer()
returns trigger language plpgsql security invoker set search_path = ''
as $$
declare v_cart_customer uuid;
begin
  select c.customer_id into v_cart_customer
  from public.carts c where c.id = new.cart_id and c.status = 'active';
  if v_cart_customer is null or v_cart_customer <> (select auth.uid()) then
    raise exception 'Cart is not active or not owned by the current customer' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.store_product_offers o
    join public.stores s on s.id = o.store_id
    join public.organizations org on org.id = s.organization_id
    join public.product_skus sku on sku.id = o.sku_id
    join public.products p on p.id = sku.product_id
    where o.id = new.offer_id and o.store_id = new.store_id and o.sku_id = new.sku_id
      and o.status = 'published' and o.available_for_sale = true
      and s.status = 'active' and org.status = 'active' and org.organization_type = 'retailer'
      and sku.status = 'active' and p.status = 'active'
  ) then
    raise exception 'Offer is not currently available for this store and SKU' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function private.validate_lokli_cart_item_offer() from public, anon, authenticated;
create trigger cart_items_validate_offer before insert or update of cart_id, store_id, offer_id, sku_id, quantity
on public.cart_items for each row execute function private.validate_lokli_cart_item_offer();

create or replace function private.set_commerce_updated_at()
returns trigger language plpgsql security invoker set search_path = ''
as $$ begin new.updated_at := now(); return new; end; $$;
revoke all on function private.set_commerce_updated_at() from public, anon, authenticated;
create trigger customer_addresses_set_updated_at before update on public.customer_addresses for each row execute function private.set_commerce_updated_at();
create trigger carts_set_updated_at before update on public.carts for each row execute function private.set_commerce_updated_at();
create trigger cart_items_set_updated_at before update on public.cart_items for each row execute function private.set_commerce_updated_at();
create trigger checkout_groups_set_updated_at before update on public.checkout_groups for each row execute function private.set_commerce_updated_at();
create trigger store_orders_set_updated_at before update on public.store_orders for each row execute function private.set_commerce_updated_at();

alter table public.customer_addresses enable row level security;
alter table public.carts enable row level security;
alter table public.cart_items enable row level security;
alter table public.checkout_groups enable row level security;
alter table public.store_orders enable row level security;
alter table public.store_order_items enable row level security;

create policy customer_addresses_select_own on public.customer_addresses for select to authenticated using ((select auth.uid()) = user_id);
create policy customer_addresses_insert_own on public.customer_addresses for insert to authenticated with check ((select auth.uid()) = user_id);
create policy customer_addresses_update_own on public.customer_addresses for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy customer_addresses_delete_own on public.customer_addresses for delete to authenticated using ((select auth.uid()) = user_id);

create policy carts_select_own on public.carts for select to authenticated using ((select auth.uid()) = customer_id);
create policy carts_insert_own on public.carts for insert to authenticated with check ((select auth.uid()) = customer_id);
create policy carts_update_own on public.carts for update to authenticated using ((select auth.uid()) = customer_id) with check ((select auth.uid()) = customer_id);
create policy carts_delete_own on public.carts for delete to authenticated using ((select auth.uid()) = customer_id);

create policy cart_items_select_own_cart on public.cart_items for select to authenticated using (
  exists (select 1 from public.carts c where c.id = cart_id and c.customer_id = (select auth.uid()))
);
create policy cart_items_insert_own_active_cart on public.cart_items for insert to authenticated with check (
  exists (select 1 from public.carts c where c.id = cart_id and c.customer_id = (select auth.uid()) and c.status = 'active')
);
create policy cart_items_update_own_active_cart on public.cart_items for update to authenticated using (
  exists (select 1 from public.carts c where c.id = cart_id and c.customer_id = (select auth.uid()) and c.status = 'active')
) with check (
  exists (select 1 from public.carts c where c.id = cart_id and c.customer_id = (select auth.uid()) and c.status = 'active')
);
create policy cart_items_delete_own_cart on public.cart_items for delete to authenticated using (
  exists (select 1 from public.carts c where c.id = cart_id and c.customer_id = (select auth.uid()))
);

create policy checkout_groups_customer_select on public.checkout_groups for select to authenticated using ((select auth.uid()) = customer_id);
create policy store_orders_customer_or_store_select on public.store_orders for select to authenticated using (
  customer_id = (select auth.uid())
  or private.has_store_role(store_id, array['owner','admin','manager','cashier','stock_manager','viewer'])
  or private.has_org_role(organization_id, array['owner','admin'])
);
create policy store_order_items_customer_or_store_select on public.store_order_items for select to authenticated using (
  exists (
    select 1 from public.store_orders so
    where so.id = store_order_items.store_order_id
      and so.store_id = store_order_items.store_id
      and (
        so.customer_id = (select auth.uid())
        or private.has_store_role(so.store_id, array['owner','admin','manager','cashier','stock_manager','viewer'])
        or private.has_org_role(so.organization_id, array['owner','admin'])
      )
  )
);

grant select, insert, update, delete on public.customer_addresses to authenticated;
grant select, insert, update, delete on public.carts to authenticated;
grant select, insert, update, delete on public.cart_items to authenticated;
grant select on public.checkout_groups to authenticated;
grant select on public.store_orders to authenticated;
grant select on public.store_order_items to authenticated;
revoke all on public.customer_addresses, public.carts, public.cart_items, public.checkout_groups, public.store_orders, public.store_order_items from anon;

comment on table public.carts is 'One active customer cart can contain items from multiple Lokli stores.';
comment on table public.cart_items is 'Cart lines retain store_id so store-specific pricing and privacy remain isolated.';
comment on table public.checkout_groups is 'Customer-only parent checkout grouping multiple independent store orders.';
comment on table public.store_orders is 'One child order per store; store visibility is restricted by store membership.';
comment on table public.store_order_items is 'Store-scoped order item snapshots; no cross-store order line access.';
