-- Allow authenticated users to invoke the existing RLS-protected onboarding insert paths.
-- Row-level policies continue to restrict organization and membership ownership.
grant insert on table public.organizations, public.organization_memberships to authenticated;
