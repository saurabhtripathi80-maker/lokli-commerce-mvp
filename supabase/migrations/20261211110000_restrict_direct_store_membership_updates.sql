-- Store membership changes must go through the scoped SECURITY DEFINER RPCs.
-- Direct authenticated UPDATE allows an invitee to rewrite store_id/organization_id
-- while activating their own invited membership under the permissive self-accept
-- branch of store_memberships_update_org_or_store_admins.
--
-- The application uses accept_lokli_store_email_invitations() for invite
-- acceptance and manage_lokli_store_member() for role/status management.
-- Both are SECURITY DEFINER functions with server-side scope/permission checks.
revoke update on table public.store_memberships from authenticated;

-- Also remove any column-level UPDATE grants; revoking table-level UPDATE alone
-- does not remove separately granted column-level privileges.
revoke update (
  id,
  store_id,
  organization_id,
  user_id,
  role,
  status,
  created_by,
  created_at,
  updated_at
) on table public.store_memberships from authenticated;
