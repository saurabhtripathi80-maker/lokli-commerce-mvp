-- Organization membership management with last-owner protection.
-- SECURITY DEFINER is intentionally limited to these narrow RPCs; every call
-- derives the actor from auth.uid() and performs explicit membership checks.

create or replace function public.invite_lokli_organization_member(
  p_organization_id uuid,
  p_user_id uuid,
  p_role text default 'staff'
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_actor_role text;
  v_membership_id uuid;
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if p_user_id is null or p_user_id = v_actor then
    raise exception 'Choose another registered Lokli user' using errcode = '22023';
  end if;
  if p_role not in ('owner','admin','manager','staff','viewer') then
    raise exception 'Invalid organization role' using errcode = '22023';
  end if;

  perform 1 from public.organizations o where o.id = p_organization_id for update;
  if not found then raise exception 'Organization not found' using errcode = 'P0002'; end if;

  select om.role into v_actor_role
  from public.organization_memberships om
  where om.organization_id = p_organization_id
    and om.user_id = v_actor and om.status = 'active'
  for update;

  if v_actor_role is null or v_actor_role not in ('owner','admin') then
    raise exception 'Only an active organization owner or admin can invite members' using errcode = '42501';
  end if;
  if p_role in ('owner','admin') and v_actor_role <> 'owner' then
    raise exception 'Only an organization owner can invite an owner or admin' using errcode = '42501';
  end if;

  insert into public.organization_memberships
    (organization_id,user_id,role,status,invited_by)
  values
    (p_organization_id,p_user_id,p_role,'invited',v_actor)
  returning id into v_membership_id;

  return v_membership_id;
end;
$function$;

create or replace function public.manage_lokli_organization_member(
  p_organization_id uuid,
  p_membership_id uuid,
  p_new_role text default null,
  p_new_status text default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_actor_role text;
  v_target_role text;
  v_target_status text;
  v_owner_count integer;
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if p_new_role is null and p_new_status is null then
    raise exception 'Provide a role or status change' using errcode = '22023';
  end if;
  if p_new_role is not null and p_new_role not in ('owner','admin','manager','staff','viewer') then
    raise exception 'Invalid organization role' using errcode = '22023';
  end if;
  if p_new_status is not null and p_new_status not in ('active','suspended') then
    raise exception 'Status must be active or suspended' using errcode = '22023';
  end if;

  perform 1 from public.organizations o where o.id = p_organization_id for update;
  if not found then raise exception 'Organization not found' using errcode = 'P0002'; end if;

  select om.role into v_actor_role
  from public.organization_memberships om
  where om.organization_id = p_organization_id
    and om.user_id = v_actor and om.status = 'active'
  for update;
  if v_actor_role is null or v_actor_role not in ('owner','admin') then
    raise exception 'Only an active organization owner or admin can manage members' using errcode = '42501';
  end if;

  select om.role, om.status into v_target_role, v_target_status
  from public.organization_memberships om
  where om.id = p_membership_id and om.organization_id = p_organization_id
  for update;
  if not found then raise exception 'Organization member not found' using errcode = 'P0002'; end if;

  if v_target_role in ('owner','admin') and v_actor_role <> 'owner' then
    raise exception 'Only an organization owner can manage an owner or admin' using errcode = '42501';
  end if;
  if p_new_role in ('owner','admin') and v_actor_role <> 'owner' then
    raise exception 'Only an organization owner can assign owner or admin roles' using errcode = '42501';
  end if;

  if v_target_role = 'owner'
     and ((p_new_role is not null and p_new_role <> 'owner')
       or (p_new_status is not null and p_new_status <> 'active')) then
    select count(*) into v_owner_count
    from public.organization_memberships om
    where om.organization_id = p_organization_id
      and om.role = 'owner' and om.status = 'active';
    if v_owner_count <= 1 then
      raise exception 'The organization must always have at least one active owner' using errcode = '23514';
    end if;
  end if;

  update public.organization_memberships
  set role = coalesce(p_new_role, role),
      status = coalesce(p_new_status, status),
      updated_at = now()
  where id = p_membership_id and organization_id = p_organization_id;

  return true;
end;
$function$;

create or replace function public.transfer_lokli_organization_ownership(
  p_organization_id uuid,
  p_new_owner_membership_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_actor_membership_id uuid;
  v_target_user_id uuid;
  v_actor_role text;
  v_target_role text;
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  perform 1 from public.organizations o where o.id = p_organization_id for update;
  if not found then raise exception 'Organization not found' using errcode = 'P0002'; end if;

  select om.id, om.role into v_actor_membership_id, v_actor_role
  from public.organization_memberships om
  where om.organization_id = p_organization_id
    and om.user_id = v_actor and om.status = 'active'
  for update;
  if v_actor_role <> 'owner' or v_actor_membership_id is null then
    raise exception 'Only an active organization owner can transfer ownership' using errcode = '42501';
  end if;
  if p_new_owner_membership_id = v_actor_membership_id then
    raise exception 'Choose another active organization member' using errcode = '22023';
  end if;

  select om.user_id, om.role into v_target_user_id, v_target_role
  from public.organization_memberships om
  where om.id = p_new_owner_membership_id
    and om.organization_id = p_organization_id
    and om.status = 'active'
  for update;
  if v_target_user_id is null then
    raise exception 'The new owner must be an active member of this organization' using errcode = '22023';
  end if;

  update public.organization_memberships
  set role = 'admin', updated_at = now()
  where id = v_actor_membership_id;

  update public.organization_memberships
  set role = 'owner', updated_at = now()
  where id = p_new_owner_membership_id;

  return true;
end;
$function$;

revoke all on function public.invite_lokli_organization_member(uuid,uuid,text) from public, anon;
revoke all on function public.manage_lokli_organization_member(uuid,uuid,text,text) from public, anon;
revoke all on function public.transfer_lokli_organization_ownership(uuid,uuid) from public, anon;
grant execute on function public.invite_lokli_organization_member(uuid,uuid,text) to authenticated;
grant execute on function public.manage_lokli_organization_member(uuid,uuid,text,text) to authenticated;
grant execute on function public.transfer_lokli_organization_ownership(uuid,uuid) to authenticated;
