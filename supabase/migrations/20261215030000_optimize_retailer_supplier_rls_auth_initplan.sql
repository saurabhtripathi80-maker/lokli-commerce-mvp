-- Cache auth.uid() once per statement for this tenant-membership RLS check.
-- This preserves the exact membership predicate and only removes per-row
-- auth function re-evaluation.
drop policy if exists retailer_supplier_relationships_select on public.retailer_supplier_relationships;

create policy retailer_supplier_relationships_select
on public.retailer_supplier_relationships
for select
to authenticated
using (
  exists (
    select 1
    from public.organization_memberships om
    where om.organization_id = retailer_supplier_relationships.buyer_organization_id
      and om.user_id = (select auth.uid())
      and om.status = 'active'
      and om.role = any (array['owner', 'admin', 'manager']::text[])
  )
);
