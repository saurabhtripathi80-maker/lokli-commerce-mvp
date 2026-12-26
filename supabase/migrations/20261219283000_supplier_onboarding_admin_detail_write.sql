drop policy if exists supplier_onboarding_details_member_write on public.supplier_onboarding_details;
create policy supplier_onboarding_details_member_write on public.supplier_onboarding_details for all to authenticated
using (
 exists(select 1 from public.organization_memberships m where m.organization_id=supplier_onboarding_details.organization_id and m.user_id=(select auth.uid()) and m.status='active')
 or private.has_platform_dispute_permission((select auth.uid()),'platform.supplier.manage')
)
with check (
 exists(select 1 from public.organization_memberships m where m.organization_id=supplier_onboarding_details.organization_id and m.user_id=(select auth.uid()) and m.status='active')
 or private.has_platform_dispute_permission((select auth.uid()),'platform.supplier.manage')
);