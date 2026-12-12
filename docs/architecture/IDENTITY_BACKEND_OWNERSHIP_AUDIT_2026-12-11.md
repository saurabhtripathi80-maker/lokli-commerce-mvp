# Lokli Identity and Backend Ownership Audit — 11 Dec 2026

## Scope
Read-only source trace of the integration candidate at `0628e649a7d98c3e9b6dedeb5c4c1cbaf7a9bb28`. This audit follows the browser Supabase Auth path, Express/tRPC context, legacy OAuth/session verification, protected procedure middleware, retailer scope helpers, and AdminHub data access.

No code, schema, credentials, users, memberships, database rows, deployment settings, or production configuration were changed.

## Confirmed architecture

### 1. Two distinct authentication paths exist
- `client/src/lib/supabase.ts` creates a browser Supabase client using `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. It enables persisted sessions, refresh tokens, URL session detection and PKCE.
- `client/src/contexts/SupabaseAuthContext.tsx` models Supabase `Session`/`User`, organization memberships and store memberships.
- `server/_core/context.ts` does not read or validate a Supabase bearer token. It calls `sdk.authenticateRequest(req)` and sets `ctx.user` to the legacy Drizzle `User` type; authentication failure is converted to `null`.
- `server/_core/sdk.ts` implements the legacy Manus OAuth/session service and JWT verification.

**Finding AUTH-01:** the browser's Supabase identity is not the identity consumed by the Express/tRPC context. The source trace does not show a verified bridge between the Supabase access token and legacy `ctx.user`.

### 2. tRPC authorization is based on the legacy user
- `server/_core/trpc.ts` defines `protectedProcedure` by requiring `ctx.user`.
- `adminProcedure` checks `ctx.user.role === "admin"`.
- `server/routers.ts` exposes the legacy `auth.me` procedure and returns `ctx.user`.
- `client/src/pages/AdminHub.tsx` imports and uses the tRPC client.

**Finding AUTH-02:** AdminHub's protected data path is tied to the legacy Manus/Drizzle user and role model, not the Supabase Auth membership model used by the newer customer/retailer surfaces.

### 3. Retailer legacy router has a separate tenant model
- `server/routers/retailer.ts` uses `protectedProcedure` and calls legacy retailer access helpers.
- `server/_core/retailerAccess.ts` resolves retailer scope through Drizzle tables such as `platformProfiles`, `companies` and `stores`, using a numeric legacy user ID.
- Newer Supabase surfaces resolve organization/store memberships through Supabase Auth and Postgres/RLS.

**Finding AUTH-03:** there are two separate membership/scope authorities in the integration candidate. A role or store membership change in one system is not proven to propagate to the other.

## Risk and impact
- A successful Supabase browser login does not, by itself, establish an authenticated tRPC session.
- Legacy cookie/JWT expiry, account suspension, role changes and store membership revocation may not match Supabase session state.
- AdminHub and any remaining tRPC-protected paths can behave differently from Supabase-backed retailer/customer paths.
- Store isolation cannot be considered globally proven while each path resolves identity and tenant scope from different stores of truth.
- This is an architecture/verification finding, not evidence of an observed account compromise.

## Required target-state decision
Before implementation, the product owner must approve one authoritative identity and authorization model. Recommended direction for the Supabase-first product path:
1. Supabase Auth access token is the identity presented to the backend.
2. Express verifies the token server-side using the supported Supabase JWT verification approach; never trust client-supplied user, role, organization or store IDs.
3. Organization/store membership and status are resolved from trusted Postgres records for each request or from a securely invalidated cache.
4. Admin permissions are explicit database-backed platform permissions, not a client role claim or legacy MySQL-only role.
5. Any transitional legacy route is clearly allowlisted, isolated and covered by a documented sunset date and rollback plan.
6. Do not remove Manus OAuth, legacy cookies, Drizzle or MySQL until route parity, data migration, account linking, support recovery and rollback are tested.

## Required verification before release
- Inventory every route still using `protectedProcedure`, `adminProcedure`, `sdk.authenticateRequest`, legacy Drizzle user IDs and legacy role checks.
- Map each route to its data store, identity source, organization/store scope and required permission.
- Test Supabase-only user, legacy-only user, linked user, suspended user, revoked membership, expired token, cross-store access and admin escalation attempts.
- Verify browser login, refresh, logout and cookie/session behaviour across the chosen frontend/API deployment topology.
- Run browser E2E against the actual deployed API, not only unit tests or clean migration replay.

## Status
**BLOCKED — architecture decision and route inventory required.** This is a source-level audit of the integration candidate, not a deployed-system penetration test or proof of current production behaviour. No authentication configuration, user record, database object or deployment was changed.


## 2026-12-12 source revalidation on current integration candidate

The split was rechecked against PR #19 head `1fe39c9aa276913d6907518ca9359d5d901d1e07`:
- `server/_core/context.ts` still calls `sdk.authenticateRequest(req)` to populate the request user.
- `server/_core/sdk.ts` still contains the legacy session/JWT verification path.
- `server/_core/trpc.ts` still authorizes `protectedProcedure` from `ctx.user` and `adminProcedure` from `ctx.user.role === 'admin'`.
- `client/src/contexts/SupabaseAuthContext.tsx` still restores a Supabase Auth session and reads organization/store memberships using Supabase client APIs.

No Supabase bearer-token verification bridge was found in the Express/tRPC context in this recheck. Therefore AUTH-01/AUTH-02 remain **open architecture blockers**, not resolved by the inventory/procurement migrations.

### Implementation guardrails for the next phase

1. Preserve both auth systems until the route-to-helper inventory and account-linking policy are complete.
2. Implement a server-side Supabase token verification adapter behind a dedicated context field; do not silently map Supabase UUIDs to legacy numeric IDs.
3. Build a route allowlist and explicit identity mapping for every remaining tRPC procedure before changing middleware.
4. Resolve organization/store membership and platform-admin authority from trusted server-side records; never accept client-supplied role or tenant claims as authority.
5. Prove login, refresh, logout, expired/revoked token, suspended user, removed membership, cross-store denial, staff role and platform-admin behavior in staging.
6. Keep legacy OAuth/Drizzle routes available only as an explicitly documented transitional allowlist until parity and rollback are proven.

The product direction is Supabase-backed data and identity for the new surfaces, but the current source does not establish that all legacy routes have been migrated or safely bridged. No authentication code, session, user, membership, schema, deployment or production setting was changed.
