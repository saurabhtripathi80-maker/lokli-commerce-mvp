create or replace function private.is_lokli_manufacturer_organization(p_organization_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=p_organization_id); $$;
revoke all on function private.is_lokli_manufacturer_organization(uuid) from public,anon;
grant execute on function private.is_lokli_manufacturer_organization(uuid) to authenticated;

drop policy if exists supplier_warehouses_read_participants on public.supplier_warehouses;
create policy supplier_warehouses_read_participants on public.supplier_warehouses for select to authenticated using (
 private.has_platform_dispute_permission((select auth.uid()),'platform.read') or exists(
  select 1 from public.organization_memberships m join public.organizations o on o.id=m.organization_id
  where m.organization_id=supplier_warehouses.supplier_organization_id and m.user_id=(select auth.uid())
   and m.status='active' and m.role in ('owner','admin','manager') and o.organization_type='supplier'
   and not private.is_lokli_manufacturer_organization(o.id)
 )
);
drop policy if exists supplier_warehouses_insert_supplier on public.supplier_warehouses;
create policy supplier_warehouses_insert_supplier on public.supplier_warehouses for insert to authenticated with check (
 created_by=(select auth.uid()) and exists(
  select 1 from public.organization_memberships m join public.organizations o on o.id=m.organization_id
  where m.organization_id=supplier_warehouses.supplier_organization_id and m.user_id=(select auth.uid())
   and m.status='active' and m.role in ('owner','admin','manager') and o.organization_type='supplier'
   and not private.is_lokli_manufacturer_organization(o.id)
 )
);
drop policy if exists supplier_warehouses_update_supplier on public.supplier_warehouses;
create policy supplier_warehouses_update_supplier on public.supplier_warehouses for update to authenticated using (
 exists(select 1 from public.organization_memberships m where m.organization_id=supplier_warehouses.supplier_organization_id
  and m.user_id=(select auth.uid()) and m.status='active' and m.role in ('owner','admin','manager'))
) with check (
 exists(select 1 from public.organization_memberships m join public.organizations o on o.id=m.organization_id
  where m.organization_id=supplier_warehouses.supplier_organization_id and m.user_id=(select auth.uid())
   and m.status='active' and m.role in ('owner','admin','manager') and o.organization_type='supplier'
   and not private.is_lokli_manufacturer_organization(o.id))
);
drop policy if exists supplier_warehouses_delete_supplier on public.supplier_warehouses;
create policy supplier_warehouses_delete_supplier on public.supplier_warehouses for delete to authenticated using (
 exists(select 1 from public.organization_memberships m join public.organizations o on o.id=m.organization_id
  where m.organization_id=supplier_warehouses.supplier_organization_id and m.user_id=(select auth.uid())
   and m.status='active' and m.role in ('owner','admin','manager') and o.organization_type='supplier'
   and not private.is_lokli_manufacturer_organization(o.id))
);

drop policy if exists supplier_warehouse_stock_read_participants on public.supplier_warehouse_stock;
create policy supplier_warehouse_stock_read_participants on public.supplier_warehouse_stock for select to authenticated using (
 private.has_platform_dispute_permission((select auth.uid()),'platform.read') or exists(
  select 1 from public.organization_memberships m join public.organizations o on o.id=m.organization_id
  where m.organization_id=supplier_warehouse_stock.supplier_organization_id and m.user_id=(select auth.uid())
   and m.status='active' and m.role in ('owner','admin','manager') and o.organization_type='supplier'
   and not private.is_lokli_manufacturer_organization(o.id)
 )
);
drop policy if exists supplier_warehouse_stock_insert_supplier on public.supplier_warehouse_stock;
create policy supplier_warehouse_stock_insert_supplier on public.supplier_warehouse_stock for insert to authenticated with check (
 updated_by=(select auth.uid()) and exists(
  select 1 from public.supplier_warehouses w join public.organization_memberships m on m.organization_id=w.supplier_organization_id
  join public.organizations o on o.id=w.supplier_organization_id
  where w.id=supplier_warehouse_stock.warehouse_id and w.supplier_organization_id=supplier_warehouse_stock.supplier_organization_id
   and w.is_active and m.user_id=(select auth.uid()) and m.status='active' and m.role in ('owner','admin','manager')
   and o.organization_type='supplier' and not private.is_lokli_manufacturer_organization(o.id)
 )
);
drop policy if exists supplier_warehouse_stock_update_supplier on public.supplier_warehouse_stock;
create policy supplier_warehouse_stock_update_supplier on public.supplier_warehouse_stock for update to authenticated using (
 exists(select 1 from public.organization_memberships m where m.organization_id=supplier_warehouse_stock.supplier_organization_id
  and m.user_id=(select auth.uid()) and m.status='active' and m.role in ('owner','admin','manager'))
) with check (
 updated_by=(select auth.uid()) and exists(
  select 1 from public.supplier_warehouses w join public.organization_memberships m on m.organization_id=w.supplier_organization_id
  join public.organizations o on o.id=w.supplier_organization_id
  where w.id=supplier_warehouse_stock.warehouse_id and w.supplier_organization_id=supplier_warehouse_stock.supplier_organization_id
   and m.user_id=(select auth.uid()) and m.status='active' and m.role in ('owner','admin','manager')
   and o.organization_type='supplier' and not private.is_lokli_manufacturer_organization(o.id)
 )
);
drop policy if exists supplier_warehouse_stock_delete_supplier on public.supplier_warehouse_stock;
create policy supplier_warehouse_stock_delete_supplier on public.supplier_warehouse_stock for delete to authenticated using (
 exists(select 1 from public.organization_memberships m join public.organizations o on o.id=m.organization_id
  where m.organization_id=supplier_warehouse_stock.supplier_organization_id and m.user_id=(select auth.uid())
   and m.status='active' and m.role in ('owner','admin','manager') and o.organization_type='supplier'
   and not private.is_lokli_manufacturer_organization(o.id))
);
