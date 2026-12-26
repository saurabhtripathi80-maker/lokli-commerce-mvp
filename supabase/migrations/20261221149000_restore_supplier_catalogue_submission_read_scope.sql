-- Keep supplier organization managers able to review their own submitted
-- catalogue records while preserving submitter, retailer manager and platform-admin reads.
drop policy if exists product_catalog_submissions_select_owner_or_admin
  on public.product_catalog_submissions;
create policy product_catalog_submissions_select_owner_or_admin
on public.product_catalog_submissions
for select to authenticated
using (((submitted_by = ( SELECT auth.uid() AS uid)) OR private.is_platform_admin() OR ((store_id IS NOT NULL) AND private.has_store_permission(store_id, 'offers.manage'::text)) OR (EXISTS ( SELECT 1
   FROM organization_memberships m
  WHERE ((m.organization_id = product_catalog_submissions.supplier_organization_id) AND (m.user_id = ( SELECT auth.uid() AS uid)) AND (m.status = 'active'::text) AND (m.role = ANY (ARRAY['owner'::text, 'admin'::text, 'manager'::text])))))));
