-- A stale or suspended invitation must not break the recipient's normal sign-in.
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
  if v_org_status is null or v_store_status is null or v_org_status='suspended' or v_store_status='suspended' then
   update public.store_invitations set status='revoked',updated_at=now() where id=i.id;
   continue;
  end if;
  select om.status into v_member_status from public.organization_memberships om
  where om.organization_id=i.organization_id and om.user_id=v_user for update;
  if v_member_status='suspended' then
   update public.store_invitations set status='revoked',updated_at=now() where id=i.id;
   continue;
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
   update public.store_invitations set status='revoked',updated_at=now() where id=i.id;
   continue;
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
revoke all on function public.accept_lokli_store_email_invitations() from public,anon;
grant execute on function public.accept_lokli_store_email_invitations() to authenticated;