-- Lokli store operations permission matrix (database-enforced)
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

drop policy if exists "Store inventory visible to authorized store and organization me" on public.store_inventory;
create policy "store_inventory_read_by_permission" on public.store_inventory
for select to authenticated using (private.has_store_permission(store_id, 'inventory.read'));

drop policy if exists "Inventory movement ledger visible to authorized store and organ" on public.inventory_movements;
create policy "inventory_movements_read_by_permission" on public.inventory_movements
for select to authenticated using (private.has_store_permission(store_id, 'inventory.history.read'));

drop policy if exists store_orders_customer_or_store_select on public.store_orders;
create policy store_orders_customer_or_store_select on public.store_orders
for select to authenticated using (customer_id = (select auth.uid()) or private.has_store_permission(store_id, 'orders.read'));

drop policy if exists store_order_items_customer_or_store_select on public.store_order_items;
create policy store_order_items_customer_or_store_select on public.store_order_items
for select to authenticated using (
  exists (
    select 1 from public.store_orders so
    where so.id = store_order_items.store_order_id
      and so.store_id = store_order_items.store_id
      and (so.customer_id = (select auth.uid()) or private.has_store_permission(so.store_id, 'orders.read'))
  )
);

drop policy if exists store_product_offers_store_staff_insert on public.store_product_offers;
create policy store_product_offers_store_staff_insert on public.store_product_offers
for insert to authenticated with check (
  exists (
    select 1 from public.stores s join public.organizations o on o.id = s.organization_id
    where s.id = store_product_offers.store_id and o.organization_type = 'retailer'
      and private.has_store_permission(s.id, 'offers.manage')
      and (store_product_offers.status <> 'published' or (s.status = 'active' and o.status = 'active'))
  )
);

drop policy if exists store_product_offers_store_staff_update on public.store_product_offers;
create policy store_product_offers_store_staff_update on public.store_product_offers
for update to authenticated using (private.has_store_permission(store_id, 'offers.manage'))
with check (
  exists (
    select 1 from public.stores s join public.organizations o on o.id = s.organization_id
    where s.id = store_product_offers.store_id and o.organization_type = 'retailer'
      and private.has_store_permission(s.id, 'offers.manage')
      and (store_product_offers.status <> 'published' or (s.status = 'active' and o.status = 'active'))
  )
);

drop policy if exists store_product_offers_store_staff_delete on public.store_product_offers;
create policy store_product_offers_store_staff_delete on public.store_product_offers
for delete to authenticated using (private.has_store_permission(store_id, 'offers.manage'));
