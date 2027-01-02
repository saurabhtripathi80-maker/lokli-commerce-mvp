-- Lokli core entity baseline recovered from the existing lokli-dev schema.
-- Additive baseline for clean local migration replay; not applied to the live project.

create schema if not exists private;

create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 2 and 160),
  organization_type text not null check (organization_type in ('retailer','supplier','brand')),
  legal_name text,
  gstin text,
  status text not null default 'pending' check (status in ('pending','active','suspended')),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, organization_type)
);

create table if not exists public.organization_memberships (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete restrict,
  role text not null check (role in ('owner','admin','manager','staff','viewer')),
  status text not null default 'invited' check (status in ('invited','active','suspended')),
  invited_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, user_id)
);

create table if not exists public.stores (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  name text not null check (length(btrim(name)) between 2 and 160),
  store_code text,
  address_line1 text,
  address_line2 text,
  locality text,
  city text,
  state text,
  postal_code text,
  country_code text not null default 'IN' check (country_code = 'IN'),
  latitude numeric check (latitude is null or latitude between -90 and 90),
  longitude numeric check (longitude is null or longitude between -180 and 180),
  delivery_radius_km numeric check (delivery_radius_km is null or delivery_radius_km >= 0),
  status text not null default 'draft' check (status in ('draft','active','suspended')),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, organization_id),
  unique (organization_id, store_code)
);

create table if not exists public.store_memberships (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null,
  organization_id uuid not null,
  user_id uuid not null,
  role text not null check (role in ('owner','admin','manager','cashier','stock_manager','viewer')),
  status text not null default 'invited' check (status in ('invited','active','suspended')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint store_memberships_store_org_fk foreign key (store_id, organization_id)
    references public.stores(id, organization_id) on delete restrict,
  constraint store_memberships_org_user_fk foreign key (organization_id, user_id)
    references public.organization_memberships(organization_id, user_id) on delete restrict,
  unique (store_id, user_id)
);

create table if not exists public.product_categories (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid references public.product_categories(id) on delete set null,
  name text not null check (length(btrim(name)) between 2 and 120),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  image_path text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  category_id uuid references public.product_categories(id) on delete set null,
  title text not null check (length(btrim(title)) between 2 and 255),
  brand_name text,
  description text,
  image_path text,
  status text not null default 'draft' check (status in ('draft','active','archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.product_skus (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete restrict,
  sku_code text not null unique check (length(btrim(sku_code)) between 1 and 64),
  barcode text,
  pack_size_label text,
  quantity_unit text not null default 'piece'
    check (quantity_unit in ('piece','kg','g','litre','ml','pack','dozen')),
  pack_quantity numeric check (pack_quantity is null or pack_quantity > 0),
  mrp_paise bigint not null default 0 check (mrp_paise >= 0),
  gst_rate numeric not null default 0 check (gst_rate between 0 and 100),
  status text not null default 'draft' check (status in ('draft','active','out_of_stock','discontinued')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  hsn_code text,
  constraint product_skus_hsn_code_check
    check (hsn_code is null or hsn_code ~ '^[0-9]{4,8}$')
);

create table if not exists public.store_product_offers (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete restrict,
  sku_id uuid not null references public.product_skus(id) on delete restrict,
  selling_price_paise bigint not null check (selling_price_paise >= 0),
  status text not null default 'draft' check (status in ('draft','published','paused')),
  available_for_sale boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (store_id, sku_id)
);

create index if not exists organization_memberships_user_status_idx
  on public.organization_memberships(user_id, status);
create index if not exists stores_organization_status_idx
  on public.stores(organization_id, status);
create index if not exists store_memberships_user_status_idx
  on public.store_memberships(user_id, status);
create index if not exists products_category_status_idx
  on public.products(category_id, status);
create index if not exists product_skus_product_status_idx
  on public.product_skus(product_id, status);
create index if not exists store_product_offers_store_status_idx
  on public.store_product_offers(store_id, status, available_for_sale);

alter table public.organizations enable row level security;
alter table public.organization_memberships enable row level security;
alter table public.stores enable row level security;
alter table public.store_memberships enable row level security;
alter table public.product_categories enable row level security;
alter table public.products enable row level security;
alter table public.product_skus enable row level security;
alter table public.store_product_offers enable row level security;

create or replace function private.has_org_role(p_organization_id uuid, p_allowed_roles text[])
returns boolean
language sql stable security definer set search_path = ''
as $function$
  select coalesce(
    (select auth.uid()) is not null
    and exists (
      select 1 from public.organization_memberships m
      where m.organization_id = p_organization_id
        and m.user_id = (select auth.uid())
        and m.status = 'active'
        and m.role = any(p_allowed_roles)
    ), false
  );
$function$;

create or replace function private.has_store_role(p_store_id uuid, p_allowed_roles text[])
returns boolean
language sql stable security definer set search_path = ''
as $function$
  select coalesce(
    (select auth.uid()) is not null
    and exists (
      select 1
      from public.store_memberships sm
      join public.organization_memberships om
        on om.organization_id = sm.organization_id and om.user_id = sm.user_id
      where sm.store_id = p_store_id
        and sm.user_id = (select auth.uid())
        and sm.status = 'active'
        and om.status = 'active'
        and sm.role = any(p_allowed_roles)
    ), false
  );
$function$;

create or replace function private.is_platform_admin()
returns boolean
language sql stable security definer set search_path = ''
as $function$
  select coalesce(
    (select auth.uid()) is not null
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid())
        and p.role = 'admin'::public.app_role
        and p.account_status = 'active'::public.account_status
    ), false
  );
$function$;

revoke all on function private.has_org_role(uuid,text[]) from public, anon;
revoke all on function private.has_store_role(uuid,text[]) from public, anon;
revoke all on function private.is_platform_admin() from public, anon;
grant usage on schema private to authenticated;
grant execute on function private.has_org_role(uuid,text[]) to authenticated;
grant execute on function private.has_store_role(uuid,text[]) to authenticated;
grant execute on function private.is_platform_admin() to authenticated;

grant select, insert, update, delete on
  public.organizations, public.organization_memberships, public.stores, public.store_memberships,
  public.product_categories, public.products, public.product_skus, public.store_product_offers
to authenticated;
grant select on public.product_categories, public.products, public.product_skus, public.store_product_offers to anon;

-- Legacy retailer assortment entity required by later FK-index hardening.
-- Recovered from the existing lokli-dev schema; creates no live data changes.
create table if not exists public.retailer_assortments (
  id uuid primary key default gen_random_uuid(),
  retailer_organization_id uuid not null
    references public.organizations(id) on delete restrict,
  sku_id uuid not null references public.product_skus(id) on delete restrict,
  status text not null default 'selected'
    check (status in ('selected','active','removed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint retailer_assortments_org_sku_unique
    unique (retailer_organization_id, sku_id)
);

create index if not exists retailer_assortments_sku_idx
  on public.retailer_assortments(sku_id);

alter table public.retailer_assortments enable row level security;

create policy retailer_assortments_select_org_members
  on public.retailer_assortments for select to authenticated
  using (private.has_org_role(
    retailer_organization_id,
    array['owner','admin','manager','staff','viewer']
  ));

create policy retailer_assortments_insert_org_managers
  on public.retailer_assortments for insert to authenticated
  with check (
    exists (
      select 1 from public.organizations o
      where o.id = retailer_assortments.retailer_organization_id
        and o.organization_type = 'retailer'
    )
    and private.has_org_role(
      retailer_organization_id,
      array['owner','admin','manager']
    )
  );

create policy retailer_assortments_update_org_managers
  on public.retailer_assortments for update to authenticated
  using (private.has_org_role(
    retailer_organization_id,
    array['owner','admin','manager']
  ))
  with check (private.has_org_role(
    retailer_organization_id,
    array['owner','admin','manager']
  ));

create policy retailer_assortments_delete_org_managers
  on public.retailer_assortments for delete to authenticated
  using (private.has_org_role(
    retailer_organization_id,
    array['owner','admin','manager']
  ));

grant select, insert, update, delete on public.retailer_assortments to authenticated;
revoke all on public.retailer_assortments from anon;

-- Permission helper is defined in the identity baseline because earlier
-- store-order migrations install policies that call it before the later
-- permission-matrix migration refines this function.
create or replace function private.has_store_permission(
  p_store_id uuid,
  p_permission text
)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_org_id uuid;
begin
  if (select auth.uid()) is null or p_store_id is null or p_permission is null then
    return false;
  end if;

  select s.organization_id into v_org_id
  from public.stores s
  join public.organizations o on o.id = s.organization_id
  where s.id = p_store_id
    and o.organization_type = 'retailer'
    and o.status <> 'suspended'
    and s.status <> 'suspended';

  if v_org_id is null then
    return false;
  end if;

  if private.has_org_role(v_org_id, array['owner','admin']::text[]) then
    return true;
  end if;

  case p_permission
    when 'orders.read' then return private.has_store_role(p_store_id, array['owner','admin','manager','cashier']::text[]);
    when 'inventory.read' then return private.has_store_role(p_store_id, array['owner','admin','manager','cashier','stock_manager','viewer']::text[]);
    when 'inventory.history.read' then return private.has_store_role(p_store_id, array['owner','admin','manager','stock_manager']::text[]);
    when 'inventory.adjust' then return private.has_store_role(p_store_id, array['owner','admin','manager','stock_manager']::text[]);
    when 'pos.sell' then return private.has_store_role(p_store_id, array['owner','admin','manager','cashier']::text[]);
    when 'offers.manage' then return private.has_store_role(p_store_id, array['owner','admin','manager','stock_manager']::text[]);
    when 'customers.read' then return private.has_store_role(p_store_id, array['owner','admin','manager','cashier']::text[]);
    when 'khata.manage' then return private.has_store_role(p_store_id, array['owner','admin','manager']::text[]);
    when 'reports.read' then return private.has_store_role(p_store_id, array['owner','admin','manager']::text[]);
    when 'team.manage' then return private.has_store_role(p_store_id, array['owner','admin','manager']::text[]);
    when 'store.settings.manage' then return private.has_store_role(p_store_id, array['owner','admin','manager']::text[]);
    else return false;
  end case;
end;
$function$;

revoke all on function private.has_store_permission(uuid,text) from public, anon;
grant execute on function private.has_store_permission(uuid,text) to authenticated;
