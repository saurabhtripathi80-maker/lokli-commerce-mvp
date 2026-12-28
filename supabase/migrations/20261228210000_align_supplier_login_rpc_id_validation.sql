-- Keep both Admin login-link RPCs aligned with the 4–32 character Login ID contract.
-- The authenticated Super Admin checks, organization scope, uniqueness guards and audit events remain unchanged.

create or replace function public.admin_attach_lokli_supplier_login(
  p_supplier_organization_id uuid,
  p_supplier_auth_user_id uuid,
  p_username text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_org public.organizations%rowtype;
begin
  if v_actor is null or not exists (
    select 1 from private.company_admin_grants g
    where g.user_id = v_actor
      and g.staff_role = 'super_admin'
      and g.grant_status = 'active'
      and g.revoked_at is null
  ) then
    raise exception 'Company Super Admin permission required' using errcode = '42501';
  end if;

  if p_supplier_organization_id is null
     or p_supplier_auth_user_id is null
     or p_username is null
     or p_username !~ '^[A-Z0-9._-]{4,32}$' then
    raise exception 'Supplier, user and valid 4–32 character Supplier Login ID are required' using errcode = '22023';
  end if;

  select * into v_org
  from public.organizations o
  where o.id = p_supplier_organization_id
    and o.organization_type = 'supplier'
    and (o.status = 'active' or (o.status = 'pending' and public.lokli_supplier_test_mode_enabled()))
    and (
      not exists (
        select 1 from private.manufacturer_profiles mp
        where mp.organization_id = o.id
      )
      or exists (
        select 1 from public.supplier_onboarding_details sod
        where sod.organization_id = o.id
          and sod.business_type = 'manufacturer_distributor'
      )
    )
  for update;

  if not found then
    raise exception 'Supplier organisation not available in the current test mode' using errcode = 'P0002';
  end if;

  if not exists (select 1 from auth.users u where u.id = p_supplier_auth_user_id) then
    raise exception 'Supplier authentication identity not found' using errcode = 'P0002';
  end if;

  if exists (
    select 1 from public.supplier_login_accounts a
    where a.organization_id = p_supplier_organization_id
       or a.auth_user_id = p_supplier_auth_user_id
  ) or exists (
    select 1 from public.organization_memberships m
    where m.organization_id = p_supplier_organization_id
      and m.status = 'active'
      and m.role = 'owner'
  ) then
    raise exception 'A supplier login or active owner already exists' using errcode = '23505';
  end if;

  insert into public.organization_memberships(
    organization_id, user_id, role, status, invited_by
  ) values (
    p_supplier_organization_id, p_supplier_auth_user_id, 'owner', 'active', v_actor
  );

  insert into public.supplier_login_accounts(
    username, auth_user_id, organization_id, created_by, status
  ) values (
    p_username, p_supplier_auth_user_id, p_supplier_organization_id, v_actor, 'active'
  );

  insert into private.company_admin_audit_events(
    actor_user_id, target_user_id, action, reason, after_state
  ) values (
    v_actor,
    p_supplier_auth_user_id,
    'company_admin.supplier.login_created',
    'Created Admin-issued Supplier workspace login for ' || v_org.name,
    jsonb_build_object(
      'organization_id', p_supplier_organization_id,
      'organization_name', v_org.name,
      'username', p_username
    )
  );

  return jsonb_build_object(
    'organization_id', p_supplier_organization_id,
    'username', p_username,
    'status', 'active'
  );
end;
$$;

revoke all on function public.admin_attach_lokli_supplier_login(uuid, uuid, text) from public, anon;
grant execute on function public.admin_attach_lokli_supplier_login(uuid, uuid, text) to authenticated;

create or replace function public.admin_attach_lokli_manufacturer_login(
  p_manufacturer_organization_id uuid,
  p_supplier_auth_user_id uuid,
  p_username text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_org public.organizations%rowtype;
begin
  if v_actor is null or not exists (
    select 1 from private.company_admin_grants g
    where g.user_id = v_actor
      and g.staff_role = 'super_admin'
      and g.grant_status = 'active'
      and g.revoked_at is null
  ) then
    raise exception 'Company Super Admin permission required' using errcode = '42501';
  end if;

  if p_manufacturer_organization_id is null
     or p_supplier_auth_user_id is null
     or p_username is null
     or p_username !~ '^[A-Z0-9._-]{4,32}$' then
    raise exception 'Manufacturer, user and valid 4–32 character supplier Login ID are required' using errcode = '22023';
  end if;

  select * into v_org
  from public.organizations o
  where o.id = p_manufacturer_organization_id
    and o.organization_type = 'supplier'
    and o.status = 'active'
  for update;

  if not found or not exists (
    select 1 from private.manufacturer_profiles mp
    where mp.organization_id = p_manufacturer_organization_id
  ) then
    raise exception 'Active Lokli manufacturer organisation not found' using errcode = 'P0002';
  end if;

  if not exists (select 1 from auth.users u where u.id = p_supplier_auth_user_id) then
    raise exception 'Supplier authentication identity not found' using errcode = 'P0002';
  end if;

  if exists (
    select 1 from public.supplier_login_accounts a
    where a.organization_id = p_manufacturer_organization_id
  ) or exists (
    select 1 from public.organization_memberships m
    where m.organization_id = p_manufacturer_organization_id
      and m.status = 'active'
      and m.role = 'owner'
  ) then
    raise exception 'A manufacturer login or active owner already exists' using errcode = '23505';
  end if;

  insert into public.organization_memberships(
    organization_id, user_id, role, status, invited_by
  ) values (
    p_manufacturer_organization_id, p_supplier_auth_user_id, 'owner', 'active', v_actor
  );

  insert into public.supplier_login_accounts(
    username, auth_user_id, organization_id, created_by, status
  ) values (
    p_username, p_supplier_auth_user_id, p_manufacturer_organization_id, v_actor, 'active'
  );

  insert into private.company_admin_audit_events(
    actor_user_id, target_user_id, action, reason, after_state
  ) values (
    v_actor,
    p_supplier_auth_user_id,
    'company_admin.manufacturer.login_created',
    'Created Supplier workspace login for manufacturer ' || v_org.name,
    jsonb_build_object(
      'organization_id', p_manufacturer_organization_id,
      'organization_name', v_org.name,
      'username', p_username
    )
  );

  return jsonb_build_object(
    'organization_id', p_manufacturer_organization_id,
    'username', p_username,
    'status', 'active'
  );
end;
$$;

revoke all on function public.admin_attach_lokli_manufacturer_login(uuid, uuid, text) from public, anon;
grant execute on function public.admin_attach_lokli_manufacturer_login(uuid, uuid, text) to authenticated;
