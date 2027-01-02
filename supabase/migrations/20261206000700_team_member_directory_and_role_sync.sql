-- Organization member directory for owners/admins and synchronization of store access.
create or replace function public.manage_lokli_organization_member(p_organization_id uuid,p_membership_id uuid,p_new_role text default null,p_new_status text default null)
returns boolean language plpgsql security definer set search_path=''
as $$
declare v_actor uuid:=auth.uid(); v_actor_role text; v_target_role text; v_target_status text; v_owner_count integer; v_target_user_id uuid;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 if p_new_role is null and p_new_status is null then raise exception 'Provide a role or status change' using errcode='22023'; end if;
 if p_new_role is not null and p_new_role not in ('owner','admin','manager','staff','viewer') then raise exception 'Invalid organization role' using errcode='22023'; end if;
 if p_new_status is not null and p_new_status not in ('active','suspended') then raise exception 'Status must be active or suspended' using errcode='22023'; end if;
 perform 1 from public.organizations where id=p_organization_id for update;
 if not found then raise exception 'Organization not found' using errcode='P0002'; end if;
 select role into v_actor_role from public.organization_memberships where organization_id=p_organization_id and user_id=v_actor and status='active' for update;
 if v_actor_role is null or v_actor_role not in ('owner','admin') then raise exception 'Only an active organization owner or admin can manage members' using errcode='42501'; end if;
 select role,status,user_id into v_target_role,v_target_status,v_target_user_id from public.organization_memberships where id=p_membership_id and organization_id=p_organization_id for update;
 if not found then raise exception 'Organization member not found' using errcode='P0002'; end if;
 if v_target_role in ('owner','admin') and v_actor_role<>'owner' then raise exception 'Only an organization owner can manage an owner or admin' using errcode='42501'; end if;
 if p_new_role in ('owner','admin') and v_actor_role<>'owner' then raise exception 'Only an organization owner can assign owner or admin roles' using errcode='42501'; end if;
 if p_new_role='owner' and coalesce(p_new_status,v_target_status)<>'active' then raise exception 'A new owner must be active' using errcode='22023'; end if;
 if v_target_role='owner' and ((p_new_role is not null and p_new_role<>'owner') or (p_new_status is not null and p_new_status<>'active')) then
  select count(*) into v_owner_count from public.organization_memberships where organization_id=p_organization_id and role='owner' and status='active';
  if v_owner_count<=1 then raise exception 'The organization must always have at least one active owner' using errcode='23514'; end if;
 end if;
 update public.organization_memberships set role=coalesce(p_new_role,role),status=coalesce(p_new_status,status),updated_at=now() where id=p_membership_id and organization_id=p_organization_id;
 if p_new_status='suspended' then
  update public.store_memberships set status='suspended',updated_at=now() where organization_id=p_organization_id and user_id=v_target_user_id and status='active';
 end if;
 if v_target_role='owner' and p_new_role is not null and p_new_role<>'owner' then
  update public.store_memberships set role=case p_new_role when 'admin' then 'admin' when 'manager' then 'manager' when 'staff' then 'cashier' else 'viewer' end,updated_at=now()
  where organization_id=p_organization_id and user_id=v_target_user_id and role='owner';
 elsif p_new_role='owner' then
  update public.store_memberships set role='owner',updated_at=now() where organization_id=p_organization_id and user_id=v_target_user_id and status='active';
 end if;
 return true;
end $$;

create or replace function public.list_lokli_organization_members(p_organization_id uuid)
returns table(membership_id uuid,user_id uuid,email text,full_name text,role text,status text,created_at timestamptz)
language plpgsql security definer set search_path=''
as $$
declare v_actor uuid:=auth.uid();
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 if not exists(select 1 from public.organization_memberships where organization_id=p_organization_id and user_id=v_actor and status='active' and role in ('owner','admin')) then
  raise exception 'Only an active organization owner or admin can view organization members' using errcode='42501';
 end if;
 return query select om.id,om.user_id,u.email,p.full_name,om.role,om.status,om.created_at
 from public.organization_memberships om join auth.users u on u.id=om.user_id
 left join public.profiles p on p.id=om.user_id where om.organization_id=p_organization_id
 order by case om.role when 'owner' then 1 when 'admin' then 2 else 3 end,om.created_at;
end $$;
revoke all on function public.list_lokli_organization_members(uuid) from public,anon;
grant execute on function public.list_lokli_organization_members(uuid) to authenticated;