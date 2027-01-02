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

  if p_permission not in (
    'orders.read','inventory.read','inventory.history.read','inventory.adjust',
    'pos.sell','offers.manage','customers.read','khata.manage',
    'reports.read','team.manage','store.settings.manage'
  ) then
    return false;
  end if;

  select s.organization_id into v_org_id
  from public.stores s
  join public.organizations o on o.id = s.organization_id
  where s.id = p_store_id
    and o.organization_type = 'retailer'
    and o.status <> 'suspended'
    and s.status <> 'suspended';

  if v_org_id is null then return false; end if;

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
