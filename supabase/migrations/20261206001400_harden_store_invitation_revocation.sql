-- Require a real active membership before revoking any store invitation.
create or replace function public.revoke_lokli_store_invitation(p_invitation_id uuid)
returns boolean
language plpgsql security definer set search_path=''
as $$
declare
 v_actor uuid:=auth.uid(); v_actor_role text; v_target_role text; v_updated integer;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 select si.role into v_target_role from public.store_invitations si where si.id=p_invitation_id for update;
 if not found then raise exception 'Store invitation not found' using errcode='P0002'; end if;
 select sm.role into v_actor_role
 from public.store_invitations si
 join public.store_memberships sm on sm.store_id=si.store_id
 join public.organization_memberships om on om.organization_id=sm.organization_id and om.user_id=sm.user_id
 where si.id=p_invitation_id and sm.user_id=v_actor
   and sm.status='active' and om.status='active'
 for update of sm,om;
 if v_actor_role is null or v_actor_role not in ('owner','admin','manager') then
  raise exception 'You cannot revoke invitations for this store' using errcode='42501';
 end if;
 if v_actor_role='manager' and v_target_role in ('owner','admin','manager') then
  raise exception 'Managers cannot revoke owner, admin or manager invitations' using errcode='42501';
 end if;
 if v_actor_role='admin' and v_target_role in ('owner','admin') then
  raise exception 'Only a store owner can revoke owner or admin invitations' using errcode='42501';
 end if;
 update public.store_invitations set status='revoked',updated_at=now()
 where id=p_invitation_id and status='pending';
 get diagnostics v_updated=row_count;
 return v_updated=1;
end $$;
revoke all on function public.revoke_lokli_store_invitation(uuid) from public,anon;
grant execute on function public.revoke_lokli_store_invitation(uuid) to authenticated;