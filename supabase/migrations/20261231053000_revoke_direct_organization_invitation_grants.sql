-- Organization invitations are accessed through permission-checking SECURITY DEFINER RPCs.
-- The table has RLS enabled and intentionally has no direct client policies.
-- Remove unnecessary direct table grants from client roles without changing RPC execution.
REVOKE ALL PRIVILEGES ON TABLE public.organization_invitations FROM anon, authenticated;
