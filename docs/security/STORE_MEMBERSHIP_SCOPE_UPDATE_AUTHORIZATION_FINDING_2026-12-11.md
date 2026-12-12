# Security Finding — Store Membership Self-Acceptance Scope Can Be Rewritten

**Date:** 2026-12-11  
**Project:** `lokli-dev` / `bfjbotflpnpaxqdobjwv`  
**Severity:** High-priority authorization finding; staging reproduction required before final severity assignment  
**Status:** Confirmed by read-only policy/grant/trigger inspection; no exploit test run against live.

## Summary

The live `public.store_memberships` table has an authenticated UPDATE grant. Its UPDATE RLS policy permits a user to update their own row while it is in `invited` status, provided the new row has the same authenticated `user_id` and `status='active'`. The policy's self-acceptance branch does not constrain the new `store_id`, `organization_id`, or `created_by`.

The authenticated role has column-level UPDATE privileges on `store_id`, `organization_id`, `created_by`, `user_id`, `role`, `status`, and other columns in this table. A BEFORE UPDATE trigger prevents a user from changing their own `role`, but that trigger does not prevent changing store scope.

The table has composite foreign keys:
- `(organization_id, user_id)` references `organization_memberships(organization_id, user_id)`.
- `(store_id, organization_id)` references `stores(id, organization_id)`.

These constraints preserve valid relationships but still permit changing an invited user's `store_id` to another store within the same organization, where the user already has the corresponding organization membership. Since `private.has_store_role` and `private.has_store_permission` read the active `store_memberships` row, a successful scope rewrite could grant that user access to a different store under the same organization.

This is a high-confidence authorization gap based on the live catalog state. A controlled staging reproduction is required to prove the exact exploit path and test the fix. Do not attempt a live update, even inside a transaction.

## Read-only evidence

### RLS policy

Live policy `store_memberships_update_org_or_store_admins` is an authenticated UPDATE policy with:
- `USING`: self row while `status='invited'`, or an authorized organization/store admin.
- `WITH CHECK`: self row with `user_id=auth.uid()` and `status='active'`, or an authorized organization/store admin.

The self branch does not bind the new `store_id` or `organization_id` to the original invitation scope.

### Grants

The authenticated role has table-level SELECT, INSERT, UPDATE and DELETE on `store_memberships`. Column-level UPDATE is present for `store_id`, `organization_id`, `created_by`, `user_id`, `role`, `status`, `id`, `created_at`, and `updated_at`.

### Trigger

The only non-internal trigger found on `store_memberships` is `store_memberships_prevent_self_role_change`, calling `private.prevent_self_membership_role_change()`. That function rejects a user's own role change, but does not check `store_id`, `organization_id`, or `created_by`.

### Permission lookup

`private.has_store_role(p_store_id, p_allowed_roles)` derives access from an active `store_memberships` row matching `auth.uid()`, the requested `store_id`, active organization membership, and allowed role. Therefore the membership's store scope is security-sensitive.

## Related safer mutation paths already present

The live database contains SECURITY DEFINER RPCs intended for controlled membership changes:
- `public.accept_lokli_store_email_invitations()` — accepts pending email-based store invitations.
- `public.manage_lokli_store_member(p_store_id, p_membership_id, p_new_role, p_new_status)` — performs authorized store team role/status management.

Their exact current definitions, execute grants and client call sites still need full review before choosing the final remediation.

## Recommended remediation — do not apply to live yet

Preferred direction:
1. Remove direct UPDATE access to `public.store_memberships` for `authenticated` and route all changes through the reviewed SECURITY DEFINER RPCs.
2. If any direct update must remain, narrow column-level UPDATE privileges to only the necessary acceptance fields and strengthen the self-acceptance RLS branch so the new store/organization scope must match the specific pending invitation.
3. Keep role changes exclusively behind the owner/admin/manager-authorized RPC.
4. Review INSERT and DELETE grants/policies separately; this finding is specifically about UPDATE scope.
5. Check the frontend/backend for direct `.from('store_memberships').update(...)` calls before removing grants.

## Required staging tests

- A user invited to Store A cannot change their membership to Store B in the same organization.
- A user invited to Store A cannot change `organization_id` or `created_by`.
- The user can accept the exact pending invitation through the intended RPC.
- A manager/admin/owner can manage only permitted roles/statuses in their authorized store.
- Cross-store and cross-organization isolation tests remain green.
- The customer, retailer and delivery workflows still function after the grant change.

## Decision

**Block production release until this is resolved or formally risk-accepted.** This report records evidence and a proposed direction only. No live grants, policies, triggers, functions or data were changed.
