-- Align team roster and membership-management RPCs with the shared
-- retailer store authorization boundary. Suspended resources must not expose
-- team contact data or accept membership mutations.

CREATE OR REPLACE FUNCTION public.list_lokli_store_team_members(p_store_id uuid)
 RETURNS TABLE(membership_id uuid, store_id uuid, user_id uuid, email text, full_name text, role text, status text, created_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor uuid := auth.uid();
  v_org_id uuid;
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode='28000';
  end if;

  select s.organization_id into v_org_id
  from public.stores s
  join public.organizations o on o.id=s.organization_id
  where s.id=p_store_id
    and o.organization_type='retailer'
    and o.status <> 'suspended'
    and s.status <> 'suspended';

  if v_org_id is null then
    raise exception 'Active retailer store not found' using errcode='42501';
  end if;

  if not exists (
    select 1
    from public.store_memberships sm
    join public.organization_memberships om
      on om.organization_id=sm.organization_id and om.user_id=sm.user_id
    where sm.store_id=p_store_id and sm.organization_id=v_org_id and sm.user_id=v_actor
      and sm.status='active' and om.status='active'
      and sm.role in ('owner','admin','manager')
  ) then
    raise exception 'Only active store owners, admins or managers can view this store team' using errcode='42501';
  end if;

  return query
  select sm.id,sm.store_id,sm.user_id,u.email,p.full_name,sm.role,sm.status,sm.created_at
  from public.store_memberships sm
  join public.organization_memberships om
    on om.organization_id=sm.organization_id and om.user_id=sm.user_id
  join auth.users u on u.id=sm.user_id
  left join public.profiles p on p.id=sm.user_id
  where sm.store_id=p_store_id and sm.organization_id=v_org_id
  order by case sm.role when 'owner' then 1 when 'admin' then 2 when 'manager' then 3 else 4 end,sm.created_at;
end;
$function$;

CREATE OR REPLACE FUNCTION public.manage_lokli_store_member(
  p_store_id uuid,
  p_membership_id uuid,
  p_new_role text DEFAULT NULL::text,
  p_new_status text DEFAULT NULL::text
)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor uuid:=auth.uid();
  v_org_id uuid;
  v_actor_store_role text;
  v_actor_org_role text;
  v_target_role text;
  v_target_status text;
  v_target_user uuid;
  v_owner_count integer;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
  if p_new_role is null and p_new_status is null then
    raise exception 'Provide a role or status change' using errcode='22023';
  end if;
  if p_new_role is not null and p_new_role not in ('owner','admin','manager','cashier','stock_manager','viewer') then
    raise exception 'Invalid store role' using errcode='22023';
  end if;
  if p_new_status is not null and p_new_status not in ('active','suspended') then
    raise exception 'Status must be active or suspended' using errcode='22023';
  end if;

  select s.organization_id into v_org_id
  from public.stores s
  join public.organizations o on o.id=s.organization_id
  where s.id=p_store_id
    and o.organization_type='retailer'
    and o.status <> 'suspended'
    and s.status <> 'suspended';
  if v_org_id is null then
    raise exception 'Active retailer store not found' using errcode='42501';
  end if;

  select sm.role,om.role into v_actor_store_role,v_actor_org_role
  from public.store_memberships sm
  join public.organization_memberships om
    on om.organization_id=sm.organization_id and om.user_id=sm.user_id
  where sm.store_id=p_store_id and sm.organization_id=v_org_id and sm.user_id=v_actor
    and sm.status='active' and om.status='active'
  for update of sm,om;
  if v_actor_store_role is null then
    raise exception 'You do not have active access to this store' using errcode='42501';
  end if;

  select sm.role,sm.status,sm.user_id into v_target_role,v_target_status,v_target_user
  from public.store_memberships sm
  join public.organization_memberships om
    on om.organization_id=sm.organization_id and om.user_id=sm.user_id
  where sm.id=p_membership_id and sm.store_id=p_store_id
    and sm.organization_id=v_org_id and om.status='active'
  for update of sm,om;
  if not found then raise exception 'Store team member not found or organization membership is inactive' using errcode='P0002'; end if;

  if v_actor_store_role='manager' then
    if v_target_role in ('owner','admin','manager') then
      raise exception 'Managers cannot change owner, admin or manager access' using errcode='42501';
    end if;
    if p_new_role is not null and p_new_role not in ('cashier','stock_manager','viewer') then
      raise exception 'Managers can assign only cashier, stock manager or viewer roles' using errcode='42501';
    end if;
  elsif v_actor_store_role='admin' and v_actor_org_role<>'owner' then
    if v_target_role in ('owner','admin') or p_new_role in ('owner','admin') then
      raise exception 'Only a store owner can manage owner or admin roles' using errcode='42501';
    end if;
  elsif v_actor_store_role<>'owner' and v_actor_org_role<>'owner' then
    raise exception 'Only a store owner, admin or manager can manage this team' using errcode='42501';
  end if;

  if v_target_role='owner' and (
    (p_new_role is not null and p_new_role<>'owner')
    or (p_new_status is not null and p_new_status<>'active')
  ) then
    select count(*) into v_owner_count
    from public.store_memberships sm
    join public.organization_memberships om
      on om.organization_id=sm.organization_id and om.user_id=sm.user_id
    where sm.store_id=p_store_id and sm.organization_id=v_org_id and sm.role='owner'
      and sm.status='active' and om.status='active';
    if v_owner_count<=1 then
      raise exception 'A store must always have at least one active owner' using errcode='23514';
    end if;
  end if;

  update public.store_memberships
  set role=coalesce(p_new_role,role),
      status=coalesce(p_new_status,status),
      updated_at=now()
  where id=p_membership_id and store_id=p_store_id and organization_id=v_org_id;
  return true;
end;
$function$;
