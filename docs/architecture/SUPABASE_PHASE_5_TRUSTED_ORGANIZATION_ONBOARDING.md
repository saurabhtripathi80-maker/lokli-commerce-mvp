# Lokli Phase 5 — Trusted Organization Onboarding

**Project:** Lokli Dev (`bfjbotflpnpaxqdobjwv`, Mumbai)  
**Branch:** `feature/supabase-auth-foundation`  
**Status:** Database onboarding primitives applied and verified. App/API wiring is intentionally pending.

## Delivered

### 1. Organization bootstrap

Added `public.create_lokli_organization(name, type, legal_name, gstin)`.

- Allowed types: `retailer`, `supplier`, `brand`.
- The authenticated user's UUID is read from `auth.uid()`; caller cannot pass a user ID.
- Creates the organization with `pending` status.
- Creates the caller's first `owner` membership with `active` status in the same database transaction.
- A partial unique index permits only one owner membership per organization.
- Direct table INSERT privileges remain unavailable to authenticated users; the RPC runs as SECURITY INVOKER under narrow RLS policies.
- The RPC is executable by `authenticated`, not `anon`.

### 2. Invitation acceptance

Added `public.accept_lokli_organization_invitation(membership_id)`.

- Only the user whose UUID matches the invited membership can accept it.
- Only an `invited` non-owner membership can be activated.
- The caller cannot pass or choose a user ID.
- Function is SECURITY INVOKER; RLS controls the row update.
- Self-role changes are blocked by a database trigger.

### 3. RLS refinements

- Added narrow self-created pending-organization visibility and insert policies.
- Added initial-owner membership bootstrap policy.
- Combined overlapping policies to avoid permissive-policy performance warnings.
- Invitation acceptance and admin membership management share a controlled update policy.
- Added a trigger that rejects a user's attempt to change their own organization role.

## Security verification

Live development project checks:

- Both onboarding RPCs: SECURITY INVOKER.
- `anon` cannot execute either RPC.
- `authenticated` can execute the intended RPCs.
- Authenticated users do not have direct INSERT table privileges on organizations or memberships.
- RLS remains enabled on all four tenancy tables.
- The one-owner unique partial index was removed in Phase 5B; multiple co-owners are supported.
- No test organizations or memberships were inserted.
- Supabase security, performance, and health checks returned no warning-level findings after policy consolidation.

## Important boundary: not yet wired into the app

The current application still authenticates through Manus OAuth and uses the legacy numeric MySQL user identity. These RPCs require a verified Supabase Auth JWT so that `auth.uid()` is present. Therefore the current Manus session must not call these RPCs, and the app must not fabricate a UUID or accept a client-supplied owner identity.

Next required engineering step is a carefully staged identity bridge/cutover plan:

1. Decide how existing Manus users map to Supabase Auth UUIDs without breaking legacy numeric IDs.
2. Add server-side Supabase client configuration using server-only credentials; never expose service-role secrets to the browser.
3. Keep Manus login working until the bridge is tested and all protected routes resolve a canonical identity safely.
4. Add app onboarding UI/API calls only after the user session is a verified Supabase Auth session.
5. Add invitation creation/notification workflow and organization approval workflow.
6. Add integration tests for cross-tenant isolation, unauthorized invitation acceptance, role escalation, and duplicate owner attempts.

No existing user or commerce data was changed. No production database was touched. No MySQL migration or Manus OAuth cutover was performed.
