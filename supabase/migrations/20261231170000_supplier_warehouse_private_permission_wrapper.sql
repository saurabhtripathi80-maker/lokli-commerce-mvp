-- Keep the dispute authorization primitive private while allowing the supplier
-- warehouse RLS policy to check the platform-read override through a narrow wrapper.
revoke all on function private.has_platform_dispute_permission(uuid, text)
  from public, anon, authenticated, service_role;

create or replace function private.has_supplier_warehouse_platform_read_permission()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select private.has_platform_dispute_permission((select auth.uid()), 'platform.read');
$function$;

revoke all on function private.has_supplier_warehouse_platform_read_permission()
  from public, anon, authenticated, service_role;
grant execute on function private.has_supplier_warehouse_platform_read_permission()
  to authenticated;

drop policy if exists supplier_warehouses_read_participants on public.supplier_warehouses;
create policy supplier_warehouses_read_participants
on public.supplier_warehouses for select to authenticated
using (
  private.has_supplier_warehouse_platform_read_permission()
  or exists (
    select 1
    from public.organization_memberships m
    join public.organizations o on o.id = m.organization_id
    where m.organization_id = supplier_warehouses.supplier_organization_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
      and m.role in ('owner', 'admin', 'manager')
      and o.organization_type = 'supplier'
      and not private.is_lokli_manufacturer_organization(o.id)
  )
);

drop policy if exists supplier_warehouse_stock_read_participants on public.supplier_warehouse_stock;
create policy supplier_warehouse_stock_read_participants
on public.supplier_warehouse_stock for select to authenticated
using (
  private.has_supplier_warehouse_platform_read_permission()
  or exists (
    select 1
    from public.organization_memberships m
    join public.organizations o on o.id = m.organization_id
    where m.organization_id = supplier_warehouse_stock.supplier_organization_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
      and m.role in ('owner', 'admin', 'manager')
      and o.organization_type = 'supplier'
      and not private.is_lokli_manufacturer_organization(o.id)
  )
);
