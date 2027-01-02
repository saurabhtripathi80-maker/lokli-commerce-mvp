-- Close the NULL-role authorization gap in invitation listing.
create or replace function public.list_lokli_store_invitations(p_store_id uuid)
returns table(
  invitation_id uuid, store_id uuid, email text, role text, status text,
  expires_at timestamptz, created_at timestamptz
)
language plpgsql security definer set search_path=''
as $$
declare v_actor uuid:=auth.uid(); v_actor_role text;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 select sm.role into v_actor_role
 from public.store_memberships sm
 join public.organization_memberships om
   on om.organization_id=sm.organization_id and om.user_id=sm.user_id
 where sm.store_id=p_store_id and sm.user_id=v_actor
   and sm.status='active' and om.status='active';
 if v_actor_role is null or v_actor_role not in ('owner','admin','manager') then
  raise exception 'You cannot view invitations for this store' using errcode='42501';
 end if;
 return query
 select si.id,si.store_id,si.email,si.role,si.status,si.expires_at,si.created_at
 from public.store_invitations si where si.store_id=p_store_id
 order by si.created_at desc;
end $$;
revoke all on function public.list_lokli_store_invitations(uuid) from public,anon;
grant execute on function public.list_lokli_store_invitations(uuid) to authenticated;

-- Explicit deny policy is defence-in-depth; table access remains revoked and
-- all reads/writes are exposed only through the permission-checking RPCs.
drop policy if exists store_invitations_no_direct_access on public.store_invitations;
create policy store_invitations_no_direct_access
on public.store_invitations for all to authenticated
using (false) with check (false);