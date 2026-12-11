-- Keep explicit store memberships aligned with organization co-ownership.
create or replace function public.accept_lokli_organization_email_invitations()
returns integer language plpgsql security definer set search_path=''
as $$
declare v_user uuid:=auth.uid(); v_email text; v_confirmed timestamptz; v_count integer:=0; i record; v_status text;
begin
 if v_user is null then raise exception 'Authentication required' using errcode='28000'; end if;
 select lower(email),email_confirmed_at into v_email,v_confirmed from auth.users where id=v_user;
 if v_email is null or v_confirmed is null then return 0; end if;
 for i in select * from public.organization_invitations where email=v_email and status='pending' and expires_at>now() order by created_at for update loop
  select status into v_status from public.organization_memberships where organization_id=i.organization_id and user_id=v_user for update;
  if v_status is null then
   insert into public.organization_memberships(organization_id,user_id,role,status,invited_by) values(i.organization_id,v_user,i.role,'active',i.invited_by);
   v_count:=v_count+1;
  elsif v_status='invited' then
   update public.organization_memberships set role=i.role,status='active',invited_by=i.invited_by,updated_at=now() where organization_id=i.organization_id and user_id=v_user;
   v_count:=v_count+1;
  end if;
  if i.role='owner' then
   insert into public.store_memberships(store_id,organization_id,user_id,role,status,created_by)
   select s.id,s.organization_id,v_user,'owner','active',i.invited_by from public.stores s where s.organization_id=i.organization_id
   on conflict(store_id,user_id) do update set role='owner',status='active',updated_at=now();
  end if;
  update public.organization_invitations set status='accepted',accepted_by=v_user,accepted_at=now(),updated_at=now() where id=i.id;
 end loop;
 update public.organization_invitations set status='expired',updated_at=now() where email=v_email and status='pending' and expires_at<=now();
 return v_count;
end $$;

create or replace function public.accept_lokli_organization_invitation(p_membership_id uuid)
returns boolean language plpgsql security definer set search_path=''
as $$
declare v_user uuid:=auth.uid(); v_org uuid; v_role text; v_inviter uuid; v_updated integer;
begin
 if v_user is null then raise exception 'Authentication required' using errcode='28000'; end if;
 select organization_id,role,invited_by into v_org,v_role,v_inviter from public.organization_memberships where id=p_membership_id and user_id=v_user and status='invited' for update;
 if v_org is null then return false; end if;
 update public.organization_memberships set status='active',updated_at=now() where id=p_membership_id and user_id=v_user and status='invited';
 get diagnostics v_updated=row_count;
 if v_updated=1 and v_role='owner' then
  insert into public.store_memberships(store_id,organization_id,user_id,role,status,created_by)
  select s.id,s.organization_id,v_user,'owner','active',v_inviter from public.stores s where s.organization_id=v_org
  on conflict(store_id,user_id) do update set role='owner',status='active',updated_at=now();
 end if;
 return v_updated=1;
end $$;

create or replace function public.transfer_lokli_organization_ownership(p_organization_id uuid,p_new_owner_membership_id uuid)
returns boolean language plpgsql security definer set search_path=''
as $$
declare v_actor uuid:=auth.uid(); v_actor_id uuid; v_actor_role text; v_target_user uuid;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 perform 1 from public.organizations where id=p_organization_id for update;
 if not found then raise exception 'Organization not found' using errcode='P0002'; end if;
 select id,role into v_actor_id,v_actor_role from public.organization_memberships where organization_id=p_organization_id and user_id=v_actor and status='active' for update;
 if v_actor_role<>'owner' or v_actor_id is null then raise exception 'Only an active organization owner can transfer ownership' using errcode='42501'; end if;
 if p_new_owner_membership_id=v_actor_id then raise exception 'Choose another active organization member' using errcode='22023'; end if;
 select user_id into v_target_user from public.organization_memberships where id=p_new_owner_membership_id and organization_id=p_organization_id and status='active' for update;
 if v_target_user is null then raise exception 'The new owner must be an active organization member' using errcode='22023'; end if;
 update public.organization_memberships set role='admin',updated_at=now() where id=v_actor_id;
 update public.organization_memberships set role='owner',updated_at=now() where id=p_new_owner_membership_id;
 update public.store_memberships set role='admin',updated_at=now() where organization_id=p_organization_id and user_id=v_actor and role='owner';
 insert into public.store_memberships(store_id,organization_id,user_id,role,status,created_by)
 select s.id,s.organization_id,v_target_user,'owner','active',v_actor from public.stores s where s.organization_id=p_organization_id
 on conflict(store_id,user_id) do update set role='owner',status='active',updated_at=now();
 return true;
end $$;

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
 if p_new_status='suspended' then update public.store_memberships set status='suspended',updated_at=now() where organization_id=p_organization_id and user_id=v_target_user_id and status='active'; end if;
 if v_target_role='owner' and p_new_role is not null and p_new_role<>'owner' then
  update public.store_memberships set role=case p_new_role when 'admin' then 'admin' when 'manager' then 'manager' when 'staff' then 'cashier' else 'viewer' end,updated_at=now()
  where organization_id=p_organization_id and user_id=v_target_user_id and role='owner';
 elsif p_new_role='owner' then
  insert into public.store_memberships(store_id,organization_id,user_id,role,status,created_by)
  select s.id,s.organization_id,v_target_user_id,'owner','active',v_actor from public.stores s where s.organization_id=p_organization_id
  on conflict(store_id,user_id) do update set role='owner',status='active',updated_at=now();
 end if;
 return true;
end $$;