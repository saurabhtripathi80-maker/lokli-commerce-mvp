-- Operational inventory access is available only after both the retailer
-- organization and its store are active. Draft-store catalogue setup remains
-- available through the dedicated onboarding RPC and does not create movements.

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
  v_allowed_roles text[];
begin
  if (select auth.uid()) is null
     or p_store_id is null
     or p_permission is null then
    return false;
  end if;

  select s.organization_id
    into v_org_id
  from public.stores s
  join public.organizations o
    on o.id = s.organization_id
  where s.id = p_store_id
    and o.organization_type = 'retailer'
    and o.status = 'active'
    and s.status = 'active';

  if v_org_id is null then
    return false;
  end if;

  if private.has_org_role(v_org_id, array['owner','admin']::text[]) then
    return true;
  end if;

  v_allowed_roles := case p_permission
    when 'orders.read' then array['owner','admin','manager','cashier']::text[]
    when 'orders.manage' then array['owner','admin','manager']::text[]
    when 'inventory.read' then array['owner','admin','manager','cashier','stock_manager','viewer']::text[]
    when 'inventory.history.read' then array['owner','admin','manager','stock_manager']::text[]
    when 'inventory.adjust' then array['owner','admin','manager','stock_manager']::text[]
    when 'pos.sell' then array['owner','admin','manager','cashier']::text[]
    when 'offers.manage' then array['owner','admin','manager','stock_manager']::text[]
    when 'customers.read' then array['owner','admin','manager','cashier']::text[]
    when 'customers.manage' then array['owner','admin','manager']::text[]
    when 'khata.manage' then array['owner','admin','manager']::text[]
    when 'reports.read' then array['owner','admin','manager']::text[]
    when 'team.manage' then array['owner','admin','manager']::text[]
    when 'store.settings.manage' then array['owner','admin','manager']::text[]
    when 'payments.read' then array['owner','admin','manager']::text[]
    when 'payments.refund' then array['owner','admin','manager']::text[]
    else null
  end;

  if v_allowed_roles is null then
    return false;
  end if;

  return exists (
    select 1
    from public.store_memberships sm
    where sm.store_id = p_store_id
      and sm.organization_id = v_org_id
      and sm.user_id = (select auth.uid())
      and sm.status = 'active'
      and sm.role = any(v_allowed_roles)
  );
end;
$function$;

revoke all on function private.has_store_permission(uuid,text) from public, anon;
grant execute on function private.has_store_permission(uuid,text) to authenticated;


-- This trigger already protects store-owned SKU writes on inventory_batches
-- and inventory_movements. Extend the same central guard to store lifecycle
-- status so RPCs cannot mutate stock while a store is still in onboarding.
create or replace function private.enforce_store_owned_sku_scope()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_owner_store_id uuid;
  v_org_status text;
  v_store_status text;
  v_org_type text;
  v_sku_id uuid := (to_jsonb(new)->>'sku_id')::uuid;
  v_store_id uuid := (to_jsonb(new)->>'store_id')::uuid;
begin
  select p.owner_store_id, o.status, s.status, o.organization_type
    into v_owner_store_id, v_org_status, v_store_status, v_org_type
  from public.product_skus ps
  join public.products p on p.id = ps.product_id
  join public.stores s on s.id = v_store_id
  join public.organizations o on o.id = s.organization_id
  where ps.id = v_sku_id;

  if not found then
    raise exception 'SKU or retailer store not found' using errcode = '23503';
  end if;

  if v_org_type <> 'retailer' then
    raise exception 'Inventory operations require a retailer store' using errcode = '42501';
  end if;

  -- Draft onboarding may create zero-balance inventory placeholders and
  -- unavailable draft offers for newly-created SKUs. It must never receive
  -- stock or record a movement until both organization and store are active.
  if tg_table_name in ('inventory_batches', 'inventory_movements')
     and (v_org_status <> 'active' or v_store_status <> 'active') then
    raise exception 'Inventory operations require an active retailer store' using errcode = '42501';
  end if;

  if tg_table_name = 'store_inventory'
     and (v_org_status <> 'active' or v_store_status <> 'active')
     and (
       coalesce((to_jsonb(new)->>'on_hand_quantity')::numeric, 0) <> 0
       or coalesce((to_jsonb(new)->>'reserved_quantity')::numeric, 0) <> 0
     ) then
    raise exception 'Draft retailer stores may only create zero-balance inventory placeholders' using errcode = '42501';
  end if;

  if tg_table_name = 'store_product_offers'
     and (v_org_status <> 'active' or v_store_status <> 'active')
     and (
       coalesce((to_jsonb(new)->>'available_for_sale')::boolean, false)
       or coalesce(to_jsonb(new)->>'status', 'draft') <> 'draft'
     ) then
    raise exception 'Draft retailer stores may only create unavailable draft offers' using errcode = '42501';
  end if;

  if v_owner_store_id is not null and v_owner_store_id <> v_store_id then
    raise exception 'This retailer-created product belongs to another store' using errcode = '42501';
  end if;

  return new;
end;
$function$;
