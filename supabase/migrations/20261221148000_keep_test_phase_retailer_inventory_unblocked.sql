-- During the test phase, retailer owners/admins can use inventory even
-- while onboarding is pending/draft. Only suspended org/store and cross-store
-- SKU access are blocked; there is no activation gate on inventory operations.

CREATE OR REPLACE FUNCTION private.has_store_permission(p_store_id uuid, p_permission text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    and o.status <> 'suspended'
    and s.status <> 'suspended';

  if v_org_id is null then
    return false;
  end if;

  -- Preserve organization owner/admin access exactly as before.
  if private.has_org_role(v_org_id, array['owner','admin']::text[]) then
    return true;
  end if;

  v_allowed_roles := case p_permission
    when 'orders.read' then array['owner','admin','manager','cashier']::text[]
    when 'orders.manage' then array['owner','admin','manager']::text[]
    when 'inventory.read' then array['owner','admin','manager','cashier','stock_manager','viewer']::text[]
    when 'inventory.history.read' then array['owner','admin','manager','stock_manager']::text[]
    when 'inventory.adjust' then array['owner','admin','manager','stock_manager']::text[]
    when 'inventory.manage' then array['owner','admin','manager','stock_manager']::text[]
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

  -- Store-only authorization is tied to this exact store and organization.
  -- has_store_role() is deliberately not changed: membership grant/revoke
  -- policies that call it retain their existing organization-membership gate.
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

CREATE OR REPLACE FUNCTION private.enforce_store_owned_sku_scope()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_owner_store_id uuid;
  v_sku_id uuid := (to_jsonb(new)->>'sku_id')::uuid;
  v_store_id uuid := (to_jsonb(new)->>'store_id')::uuid;
begin
  select p.owner_store_id into v_owner_store_id
  from public.product_skus ps
  join public.products p on p.id = ps.product_id
  where ps.id = v_sku_id;

  if not found then
    raise exception 'SKU not found' using errcode = '23503';
  end if;
  if v_owner_store_id is not null and v_owner_store_id <> v_store_id then
    raise exception 'This retailer-created product belongs to another store' using errcode = '42501';
  end if;
  return new;
end;
$function$;
