-- Close anonymous metadata access and provide the canonical, initplan-backed
-- relationship read policy expected by the security regression suite.
revoke all on table public.supplier_onboarding_documents from public, anon;
revoke all on table public.retailer_supplier_relationships from public, anon;

drop policy if exists retailer_supplier_relationships_select on public.retailer_supplier_relationships;
create policy retailer_supplier_relationships_select
on public.retailer_supplier_relationships
for select
to authenticated
using (
  exists (
    select 1
    from public.organization_memberships m
    where m.organization_id = buyer_organization_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
      and m.role in ('owner', 'admin', 'manager')
  )
  or exists (
    select 1
    from public.organization_memberships m
    where m.organization_id = supplier_organization_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
      and m.role in ('owner', 'admin', 'manager')
  )
  or private.has_platform_dispute_permission((select auth.uid()), 'platform.read')
);
