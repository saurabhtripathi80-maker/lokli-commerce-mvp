-- Prevent invited users from activating or changing their own membership
-- through direct table updates. Verified-email invitation acceptance is handled
-- by the SECURITY DEFINER acceptance RPCs, which validate the invitation email
-- and assign the role stored on the invitation.
begin;

drop policy if exists organization_memberships_update_invite_or_admin
  on public.organization_memberships;

create policy organization_memberships_update_invite_or_admin
on public.organization_memberships
for update to authenticated
using (
  role <> 'owner'
  and private.has_org_role(organization_id, array['owner','admin']::text[])
)
with check (
  role <> 'owner'
  and private.has_org_role(organization_id, array['owner','admin']::text[])
);

drop policy if exists store_memberships_update_org_or_store_admins
  on public.store_memberships;

create policy store_memberships_update_org_or_store_admins
on public.store_memberships
for update to authenticated
using (
  role <> 'owner'
  and (
    private.has_org_role(organization_id, array['owner','admin']::text[])
    or private.has_store_role(store_id, array['owner','admin']::text[])
  )
)
with check (
  role <> 'owner'
  and (
    private.has_org_role(organization_id, array['owner','admin']::text[])
    or private.has_store_role(store_id, array['owner','admin']::text[])
  )
);

commit;
