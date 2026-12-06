-- Store staff must not discover every location in their organisation.
-- Organisation owners/admins retain organisation-wide visibility; all other
-- roles must have an active membership for the specific store being read.
drop policy if exists stores_select_org_or_store_members on public.stores;
create policy stores_select_org_or_store_members
on public.stores
for select
to authenticated
using (
  private.has_org_role(organization_id, array['owner','admin']::text[])
  or private.has_store_role(
    id,
    array['owner','admin','manager','cashier','stock_manager','viewer']::text[]
  )
);