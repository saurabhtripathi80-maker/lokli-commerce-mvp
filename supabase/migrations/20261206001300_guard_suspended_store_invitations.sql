-- Do not create or accept store invitations for suspended organisations/stores.
create or replace function public.create_lokli_store_email_invitation(
  p_store_id uuid, p_email text, p_role text default 'cashier'
)
returns uuid language plpgsql security definer set search_path=''
as $$
declare
 v_actor uuid:=auth.uid(); v_org_id uuid; v_store_status text; v_org_status text;
 v_actor_store_role text; v_actor_org_role text; v_email text:=lower(btrim(coalesce(p_email,''))); v_id uuid;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 if v_email !~ '^[a-z0-9._%+-]+@[a-z0-9.-]+[.][a-z]{2,}$' then raise exception 'Enter a valid email address' using errcode='22023'; end if;
 if p_role is null or p_role not in ('owner','admin','manager','cashier','stock_manager','viewer') then raise exception 'Invalid store role' using errcode='22023'; end if;
 select s.organization_id,s.status into v_org_id,v_store_status from public.stores s where s.id=p_store_id for update;
 if v_org_id is null then raise exception 'Store not found' using errcode='P0002'; end if;
 select o.status into v_org_status from public.organizations o where o.id=v_org_id for update;
 if v_org_status='suspended' or v_store_status='suspended' then raise exception 'Invitations are disabled for suspended organisations or stores' using errcode='42501'; end if;
 select sm.role,om.role into v_actor_store_role,v_actor_org_role
 from public.store_memberships sm join public.organization_memberships om
 on om.organization_id=sm.organization_id and om.user_id=sm.user_id
 where sm.store_id=p_store_id and sm.user_id=v_actor and sm.status='active' and om.status='active'
 for update of sm,om;
 if v_actor_store_role is null or v_actor_store_role not in ('owner','admin','manager') then
  raise exception 'Only a store owner, admin or manager can invite store staff' using errcode='42501';
 end if;
 if p_role in ('owner','admin') and v_actor_store_role<>'owner' and v_actor_org_role<>'owner' then
  raise exception 'Only a store owner can invite a store owner or admin' using errcode='42501';
 end if;
 if v_actor_store_role='manager' and p_role not in ('cashier','stock_manager','viewer') then
  raise exception 'Managers can invite only cashier, stock manager or viewer roles' using errcode='42501';
 end if;
 if v_actor_store_role='admin' and p_role in ('owner','admin') then
  raise exception 'Store admins cannot invite another owner or admin' using errcode='42501';
 end if;
 if exists(select 1 from auth.users u join public.store_memberships sm on sm.user_id=u.id
  where sm.store_id=p_store_id and lower(u.email)=v_email and sm.status in ('active','invited','suspended')) then
  raise exception 'This user already has store access or a suspended membership. Manage the existing membership instead.' using errcode='23505';
 end if;
 insert into public.store_invitations(store_id,organization_id,email,role,status,invited_by,expires_at)
 values(p_store_id,v_org_id,v_email,p_role,'pending',v_actor,now()+interval '7 days')
 on conflict(store_id,email) where status='pending'
 do update set role=excluded.role,invited_by=excluded.invited_by,expires_at=excluded.expires_at,updated_at=now()
 returning id into v_id;
 return v_id;
end $$;

create or replace function public.accept_lokli_store_email_invitations()
returns integer language plpgsql security definer set search_path=''
as $$
declare
 v_user uuid:=auth.uid(); v_email text; v_confirmed timestamptz; i record;
 v_org_status text; v_store_status text; v_member_status text; v_count integer:=0;
begin
 if v_user is null then raise exception 'Authentication required' using errcode='28000'; end if;
 select lower(u.email),u.email_confirmed_at into v_email,v_confirmed from auth.users u where u.id=v_user;
 if v_email is null or v_confirmed is null then return 0; end if;
 for i in select si.* from public.store_invitations si
  where si.email=v_email and si.status='pending' and si.expires_at>now()
  order by si.created_at for update
 loop
  select o.status into v_org_status from public.organizations o where o.id=i.organization_id for update;
  select s.status into v_store_status from public.stores s where s.id=i.store_id and s.organization_id=i.organization_id for update;
  if v_org_status is null or v_store_status is null then
   update public.store_invitations set status='expired',updated_at=now() where id=i.id;
   continue;
  end if;
  if v_org_status='suspended' or v_store_status='suspended' then
   raise exception 'This organisation or store is suspended. Contact its owner.' using errcode='42501';
  end if;
  select om.status into v_member_status from public.organization_memberships om
  where om.organization_id=i.organization_id and om.user_id=v_user for update;
  if v_member_status='suspended' then
   raise exception 'Your organisation access is suspended. Contact its owner.' using errcode='42501';
  elsif v_member_status='invited' then
   update public.organization_memberships set role='staff',status='active',updated_at=now()
   where organization_id=i.organization_id and user_id=v_user;
  elsif v_member_status is null then
   insert into public.organization_memberships(organization_id,user_id,role,status,invited_by)
   values(i.organization_id,v_user,'staff','active',i.invited_by);
  end if;
  select sm.status into v_member_status from public.store_memberships sm
  where sm.store_id=i.store_id and sm.user_id=v_user for update;
  if v_member_status='suspended' then
   raise exception 'Your access to this store is suspended. Contact its owner.' using errcode='42501';
  elsif v_member_status='invited' then
   update public.store_memberships set role=i.role,status='active',updated_at=now()
   where store_id=i.store_id and user_id=v_user;
  elsif v_member_status is null then
   insert into public.store_memberships(store_id,organization_id,user_id,role,status,created_by)
   values(i.store_id,i.organization_id,v_user,i.role,'active',i.invited_by);
  end if;
  update public.store_invitations set status='accepted',accepted_by=v_user,accepted_at=now(),updated_at=now() where id=i.id;
  v_count:=v_count+1;
 end loop;
 update public.store_invitations set status='expired',updated_at=now()
 where email=v_email and status='pending' and expires_at<=now();
 return v_count;
end $$;
revoke all on function public.create_lokli_store_email_invitation(uuid,text,text) from public,anon;
revoke all on function public.accept_lokli_store_email_invitations() from public,anon;
grant execute on function public.create_lokli_store_email_invitation(uuid,text,text) to authenticated;
grant execute on function public.accept_lokli_store_email_invitations() to authenticated;