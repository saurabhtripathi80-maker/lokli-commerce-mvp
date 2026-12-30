-- Restore the server-side privileges required by the supplier onboarding Edge Function.
-- Browser roles remain governed by existing RLS policies and grants.
grant select, insert, update, delete on table
  public.supplier_login_accounts,
  public.organizations,
  public.organization_memberships,
  public.supplier_onboarding_details
to service_role;
