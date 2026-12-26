-- Preserve supplier onboarding access while avoiding an overlapping ALL policy on SELECT.
-- The former ALL policy also granted SELECT to supplier managers; retain that behavior
-- in the consolidated SELECT policy and scope writes to their respective commands.

drop policy if exists supplier_onboarding_details_member_read on public.supplier_onboarding_details;
drop policy if exists supplier_onboarding_details_member_write on public.supplier_onboarding_details;

create policy supplier_onboarding_details_member_read
on public.supplier_onboarding_details
for select to authenticated
using (
  exists (
    select 1
    from public.organization_memberships m
    where m.organization_id = supplier_onboarding_details.organization_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
  )
  or private.has_platform_dispute_permission((select auth.uid()), 'platform.read')
  or private.has_platform_dispute_permission((select auth.uid()), 'platform.supplier.manage')
);

create policy supplier_onboarding_details_member_insert
on public.supplier_onboarding_details
for insert to authenticated
with check (
  exists (
    select 1
    from public.organization_memberships m
    where m.organization_id = supplier_onboarding_details.organization_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
  )
  or private.has_platform_dispute_permission((select auth.uid()), 'platform.supplier.manage')
);

create policy supplier_onboarding_details_member_update
on public.supplier_onboarding_details
for update to authenticated
using (
  exists (
    select 1
    from public.organization_memberships m
    where m.organization_id = supplier_onboarding_details.organization_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
  )
  or private.has_platform_dispute_permission((select auth.uid()), 'platform.supplier.manage')
)
with check (
  exists (
    select 1
    from public.organization_memberships m
    where m.organization_id = supplier_onboarding_details.organization_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
  )
  or private.has_platform_dispute_permission((select auth.uid()), 'platform.supplier.manage')
);

create policy supplier_onboarding_details_member_delete
on public.supplier_onboarding_details
for delete to authenticated
using (
  exists (
    select 1
    from public.organization_memberships m
    where m.organization_id = supplier_onboarding_details.organization_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
  )
  or private.has_platform_dispute_permission((select auth.uid()), 'platform.supplier.manage')
);
