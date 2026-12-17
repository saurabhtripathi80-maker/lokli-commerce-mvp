-- Allow active store-only memberships to exercise only their assigned
-- store permissions. Do not alter has_store_role(): its organization-membership
-- requirement remains in place for store-membership administration policies.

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


-- Replace only operational store-read/settings policies that previously
-- depended on has_store_role(). Store-membership administration policies
-- are intentionally untouched and keep their existing org-membership gate.

drop policy if exists products_store_custom_select on public.products;
create policy products_store_custom_select
on public.products
for select
to authenticated
using (
  status = 'active'
  and owner_store_id is not null
  and private.has_store_permission(owner_store_id, 'inventory.read')
);

drop policy if exists product_skus_store_custom_select on public.product_skus;
create policy product_skus_store_custom_select
on public.product_skus
for select
to authenticated
using (
  status = 'active'
  and exists (
    select 1
    from public.products p
    where p.id = product_skus.product_id
      and p.status = 'active'
      and p.owner_store_id is not null
      and private.has_store_permission(p.owner_store_id, 'inventory.read')
  )
);

drop policy if exists store_product_offers_authenticated_select on public.store_product_offers;
create policy store_product_offers_authenticated_select
on public.store_product_offers
for select
to authenticated
using (
  (
    status = 'published'
    and available_for_sale = true
    and exists (
      select 1
      from public.stores s
      join public.organizations o on o.id = s.organization_id
      where s.id = store_product_offers.store_id
        and s.status = 'active'
        and o.status = 'active'
        and o.organization_type = 'retailer'
    )
  )
  or private.has_store_permission(store_id, 'inventory.read')
);

drop policy if exists stores_select_org_or_store_members on public.stores;
create policy stores_select_org_or_store_members
on public.stores
for select
to authenticated
using (
  private.has_store_permission(id, 'inventory.read')
);

drop policy if exists stores_update_authorized_staff on public.stores;
create policy stores_update_authorized_staff
on public.stores
for update
to authenticated
using (
  private.has_store_permission(id, 'store.settings.manage')
)
with check (
  private.has_store_permission(id, 'store.settings.manage')
);
