create table if not exists public.supplier_warehouses (
  id uuid primary key default gen_random_uuid(),
  supplier_organization_id uuid not null references public.organizations(id) on delete cascade,
  warehouse_code text not null default ('WH-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))),
  name text not null check (length(btrim(name)) between 2 and 120),
  address_line1 text, locality text, city text, state text, postal_code text,
  contact_name text, contact_phone text,
  service_pincodes text[] not null default '{}',
  delivery_days text[] not null default '{}',
  estimated_delivery_days integer check (estimated_delivery_days is null or estimated_delivery_days between 0 and 90),
  is_default boolean not null default false,
  is_active boolean not null default true,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (supplier_organization_id, warehouse_code)
);
create unique index if not exists supplier_warehouses_one_default_idx on public.supplier_warehouses(supplier_organization_id) where is_default;
create index if not exists supplier_warehouses_org_active_idx on public.supplier_warehouses(supplier_organization_id,is_active,created_at desc);
alter table public.supplier_warehouses enable row level security;
revoke all on public.supplier_warehouses from public,anon;
grant select,insert,update,delete on public.supplier_warehouses to authenticated;
create policy supplier_warehouses_read_participants on public.supplier_warehouses for select to authenticated using (
 private.has_platform_dispute_permission((select auth.uid()),'platform.read') or exists(
  select 1 from public.organization_memberships m join public.organizations o on o.id=m.organization_id
  where m.organization_id=supplier_warehouses.supplier_organization_id and m.user_id=(select auth.uid())
   and m.status='active' and m.role in ('owner','admin','manager') and o.organization_type='supplier'
   and not exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=o.id)
 )
);
create policy supplier_warehouses_insert_supplier on public.supplier_warehouses for insert to authenticated with check (
 created_by=(select auth.uid()) and exists(
  select 1 from public.organization_memberships m join public.organizations o on o.id=m.organization_id
  where m.organization_id=supplier_warehouses.supplier_organization_id and m.user_id=(select auth.uid())
   and m.status='active' and m.role in ('owner','admin','manager') and o.organization_type='supplier'
   and o.status='active' and not exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=o.id)
 )
);
create policy supplier_warehouses_update_supplier on public.supplier_warehouses for update to authenticated using (
 exists(select 1 from public.organization_memberships m where m.organization_id=supplier_warehouses.supplier_organization_id
  and m.user_id=(select auth.uid()) and m.status='active' and m.role in ('owner','admin','manager'))
) with check (
 exists(select 1 from public.organization_memberships m join public.organizations o on o.id=m.organization_id
  where m.organization_id=supplier_warehouses.supplier_organization_id and m.user_id=(select auth.uid())
   and m.status='active' and m.role in ('owner','admin','manager') and o.organization_type='supplier'
   and not exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=o.id))
);
create policy supplier_warehouses_delete_supplier on public.supplier_warehouses for delete to authenticated using (
 exists(select 1 from public.organization_memberships m join public.organizations o on o.id=m.organization_id
  where m.organization_id=supplier_warehouses.supplier_organization_id and m.user_id=(select auth.uid())
   and m.status='active' and m.role in ('owner','admin','manager') and o.organization_type='supplier'
   and not exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=o.id))
);

create table if not exists public.supplier_warehouse_stock (
 id uuid primary key default gen_random_uuid(),
 supplier_organization_id uuid not null references public.organizations(id) on delete cascade,
 warehouse_id uuid not null references public.supplier_warehouses(id) on delete cascade,
 sku_id uuid not null references public.product_skus(id) on delete restrict,
 available_quantity numeric(14,3) not null default 0 check (available_quantity>=0),
 reserved_quantity numeric(14,3) not null default 0 check (reserved_quantity>=0),
 reorder_level numeric(14,3) not null default 0 check (reorder_level>=0),
 batch_number text, manufactured_on date, expires_on date,
 updated_by uuid references auth.users(id),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 check (expires_on is null or manufactured_on is null or expires_on>=manufactured_on)
);
create unique index if not exists supplier_warehouse_stock_batch_identity_idx on public.supplier_warehouse_stock(warehouse_id,sku_id,coalesce(batch_number,''));
create index if not exists supplier_warehouse_stock_supplier_idx on public.supplier_warehouse_stock(supplier_organization_id,warehouse_id,sku_id);
alter table public.supplier_warehouse_stock enable row level security;
revoke all on public.supplier_warehouse_stock from public,anon;
grant select,insert,update,delete on public.supplier_warehouse_stock to authenticated;
create policy supplier_warehouse_stock_read_participants on public.supplier_warehouse_stock for select to authenticated using (
 private.has_platform_dispute_permission((select auth.uid()),'platform.read') or exists(
  select 1 from public.organization_memberships m join public.organizations o on o.id=m.organization_id
  where m.organization_id=supplier_warehouse_stock.supplier_organization_id and m.user_id=(select auth.uid())
   and m.status='active' and m.role in ('owner','admin','manager') and o.organization_type='supplier'
   and not exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=o.id)
 )
);
create policy supplier_warehouse_stock_insert_supplier on public.supplier_warehouse_stock for insert to authenticated with check (
 updated_by=(select auth.uid()) and exists(
  select 1 from public.supplier_warehouses w join public.organization_memberships m on m.organization_id=w.supplier_organization_id
  join public.organizations o on o.id=w.supplier_organization_id
  where w.id=supplier_warehouse_stock.warehouse_id and w.supplier_organization_id=supplier_warehouse_stock.supplier_organization_id
   and w.is_active and m.user_id=(select auth.uid()) and m.status='active' and m.role in ('owner','admin','manager')
   and o.organization_type='supplier' and not exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=o.id)
 )
);
create policy supplier_warehouse_stock_update_supplier on public.supplier_warehouse_stock for update to authenticated using (
 exists(select 1 from public.organization_memberships m where m.organization_id=supplier_warehouse_stock.supplier_organization_id
  and m.user_id=(select auth.uid()) and m.status='active' and m.role in ('owner','admin','manager'))
) with check (
 updated_by=(select auth.uid()) and exists(
  select 1 from public.supplier_warehouses w join public.organization_memberships m on m.organization_id=w.supplier_organization_id
  join public.organizations o on o.id=w.supplier_organization_id
  where w.id=supplier_warehouse_stock.warehouse_id and w.supplier_organization_id=supplier_warehouse_stock.supplier_organization_id
   and m.user_id=(select auth.uid()) and m.status='active' and m.role in ('owner','admin','manager')
   and o.organization_type='supplier' and not exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=o.id)
 )
);
create policy supplier_warehouse_stock_delete_supplier on public.supplier_warehouse_stock for delete to authenticated using (
 exists(select 1 from public.organization_memberships m join public.organizations o on o.id=m.organization_id
  where m.organization_id=supplier_warehouse_stock.supplier_organization_id and m.user_id=(select auth.uid())
   and m.status='active' and m.role in ('owner','admin','manager') and o.organization_type='supplier'
   and not exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=o.id))
);
