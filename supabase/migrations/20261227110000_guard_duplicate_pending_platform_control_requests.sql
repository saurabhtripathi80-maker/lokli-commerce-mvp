-- Prevent concurrent Super Admin requests from creating multiple pending decisions for one control.
-- Existing pending requests were checked before rollout; the invariant is enforced at the database layer.
create unique index if not exists company_admin_control_requests_one_pending_per_control_idx
  on private.company_admin_platform_control_requests (control_key)
  where status = 'pending';
