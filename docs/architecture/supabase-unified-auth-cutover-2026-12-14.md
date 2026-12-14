# Lokli unified Supabase authentication cutover

Status: branch-only implementation plan and verified baseline. No production or live-database changes.

## Goal

Make Supabase Auth the sole authentication provider for Customer, Retailer, Supplier, and Admin. Remove the Manus OAuth dependency only after every protected route has moved to verified Supabase identity and existing Admin authority has been safely transferred.

Authentication and authorization remain separate:
- Supabase Auth proves the user's identity.
- Server-side Lokli authorization decides whether that identity may access a workspace or platform-admin operation.
- Store and organization access continues to be based on active Supabase memberships and RLS.
- Platform Admin access is a separately controlled server-side grant. A user cannot grant this role to themselves.

## Verified baseline (2026-12-14)

- Customer/Retailer/Supplier sign-in already uses Supabase Auth in the client.
- The server currently verifies Supabase tokens independently from the legacy Manus/MySQL session.
- `server/routers.ts` exposes `auth.me` from the legacy identity; `server/_core/trpc.ts` protects legacy procedures using `ctx.user` and `users.role === 'admin'`.
- `client/src/App.tsx` gates `/admin` and `/admin/controls` through the legacy `auth.me` procedure and calls the Manus `startLogin('/admin')` flow.
- `client/src/const.ts`, `server/_core/oauth.ts`, `server/_core/app.ts`, and `shared/const.ts` contain the Manus OAuth flow and state/cookie handling.
- Supabase `public.profiles.role` supports `customer`, `retailer`, `delivery_person`, `admin`, and `supplier`.
- Read-only live profile aggregation returned one `customer` profile and zero `admin` profiles. This does not identify or map any legacy Admin account.
- The live `profile_update_own` RLS policy is row-scoped to `auth.uid() = id`. A separate column-privilege check confirmed that the `authenticated` role cannot UPDATE the table generally and cannot UPDATE `profiles.role`, while it can update `full_name` and `phone`. Therefore, the broad row policy alone does not currently grant self-promotion through the Data API.
- Existing legacy Admin authority remains in the MySQL `users.role` field. There is no verified Supabase UUID ↔ legacy integer user mapping yet.
- The current branch already has independent Supabase request verification and context regression tests. These are a foundation, not proof that all legacy routers have migrated.

## Non-negotiable safety rules

1. Never map identities by email, phone, display name, or user-editable metadata.
2. Never trust `user_metadata` or client-supplied role values for authorization.
3. Never grant Admin based only on a Supabase session, email address, or the presence of a profile row.
4. Preserve the existing legacy Admin path until the existing Admin account has been independently verified and its authority has a reviewed Supabase representation.
5. Use a private, non-API-exposed registry/grant store. No direct browser writes to Admin grants or identity links.
6. Privileged changes must be server-only, narrowly scoped, auditable, revocable, and covered by negative tests.
7. Do not put a service-role key in the browser or use it for ordinary request-scoped RLS operations.
8. Do not remove legacy context, OAuth routes, or legacy cookies while any production route still depends on them.
9. Do not apply migrations to `lokli-dev` or production as part of this branch-only work.

## Cutover phases

### Phase 0 — inventory and authorization baseline (this branch)

- Record every use of `ctx.user`, `protectedProcedure`, `adminProcedure`, `auth.me`, `startLogin`, and Manus OAuth environment variables.
- Classify each route as public, Supabase-authenticated, legacy-authenticated, or platform-admin.
- Add regression tests proving Supabase-only sessions cannot access legacy routes and legacy-only sessions cannot access Supabase routes.
- Add Admin gate tests for no session, non-admin session, authorized Admin, and revoked Admin.
- Keep current production authentication unchanged.

### Phase 1 — secure Admin authority migration

- Design a private `platform_admin_grants` (or equivalent) record keyed by Supabase Auth UUID, with active/revoked status, grant provenance, verifier identity, opaque audit reference, timestamps, and revocation metadata.
- Design a separate one-to-one legacy identity link only if needed for a verified transition. Store the legacy integer ID, Supabase UUID, verification method, verifier, audit reference, and status with unique constraints in both directions.
- Require dual-session proof where available, or an explicitly approved operator-verification process with independent evidence of the existing legacy Admin authority.
- The transfer process must verify the legacy `users.role = 'admin'` authority before creating the Supabase platform-admin grant. It must reject ambiguous, conflicting, reused, or revoked links.
- Do not seed any Admin UUID or infer one from email. The live Supabase profile inventory currently has no Admin profile.
- Add a server-only resolver that checks the active grant on every protected Admin request and fails closed. Do not rely solely on stale JWT claims for immediate revocation.
- Test non-admin denial, forged metadata denial, duplicate-link denial, conflicting-link denial, replay denial, and revocation.

### Phase 2 — migrate the workspace route surface

- Inventory and migrate Customer, Retailer, Supplier, and shared platform routes from legacy `ctx.user` to verified `ctx.authUser` plus caller-scoped Supabase clients.
- Keep organization/store membership checks and database RLS authoritative.
- Validate requested organization/store IDs against active membership and the store's organization on every protected operation.
- Preserve multi-organization and multi-store membership; do not reintroduce single-store profile assumptions.
- Add end-to-end tests for each workspace, cross-store and cross-organization denial, and supplier/retailer relationship boundaries.
- Do not switch a route merely because a Supabase session exists; migrate its data access and authorization together.

### Phase 3 — Supabase-only Admin UI and session lifecycle

- Replace the Admin route's legacy `auth.me` dependency with a protected server endpoint that verifies the Supabase JWT and checks the private active platform-admin grant.
- Admin Login uses the same Supabase Login entry as other workspaces; Admin access is granted only after server verification.
- Add explicit unauthorized, forbidden, expired-session, and revoked-grant states.
- Ensure logout clears the Supabase session and any remaining legacy session only during the approved transition window.

### Phase 4 — retire Manus OAuth

Only after Phases 1–3 pass in staging:
- Remove the Manus OAuth callback route and client `startLogin` flow.
- Remove the Manus OAuth state cookie/types and unused environment variable references.
- Remove legacy identity context and legacy auth dependencies only after all route and data ownership migrations are complete.
- Remove obsolete secrets from Vercel only after the code no longer reads them and the rollback window is closed.
- Keep a documented rollback release until the production smoke tests pass.

## Required acceptance tests

- Customer can sign in with Supabase and access only their own customer resources.
- Retailer can sign in with Supabase and access only active memberships and assigned stores.
- Supplier can sign in with Supabase and access only authorized supplier organization data and retailer relationships.
- A Supabase user without a platform-admin grant cannot access Admin APIs or Admin UI.
- A user cannot grant themselves Admin using profile fields, JWT user metadata, URL parameters, or client-side state.
- A verified existing Admin can be transferred without changing their identity by email matching.
- A revoked Admin grant blocks the next protected server request.
- Legacy-only identity cannot access Supabase protected routes.
- Supabase-only identity cannot access legacy routes until that route is migrated or an explicit verified link is required.
- Cross-store and cross-organization access remains denied.
- Password login, sign-out, session refresh, email confirmation, and expired-session recovery work across all workspaces.
- No Manus OAuth URL, app ID, callback route, cookie, or runtime dependency is required after final cutover.

## Migration tooling and release gates

- Any Supabase schema migration must be generated with the Supabase CLI using `supabase migration new <descriptive-name>`, then reviewed, replayed in an isolated local database, and tested before it is eligible for a PR.
- The connected GitHub file workflow cannot run the local Supabase CLI or replay migrations. Do not hand-invent migration timestamps or apply SQL directly to the live project to bypass this gate.
- Run TypeScript, unit, authorization, RLS, migration replay, and production-build checks on the feature branch.
- Keep PR draft until all acceptance tests and the security review pass.
- No merge, live migration, production environment change, role assignment, or production deployment is authorized by this plan.

## Current blockers

1. The legacy Admin authority is not yet mapped to a verified Supabase UUID. The live Supabase profile inventory has no Admin profile.
2. The repository's legacy-protected route surface has not yet been fully inventoried and migrated.
3. The available connected GitHub workflow cannot generate/replay Supabase CLI migrations locally. A proper migration-generation and local-replay environment is required before schema implementation.
4. End-to-end test identities for Customer, Retailer, Supplier, and the existing Admin must be verified without sharing passwords or tokens.

This plan is deliberately fail-closed: Manus OAuth is not removed until the Supabase replacement can prove that it preserves Admin authority and all workspace permissions.


## Phase 0 route inventory (verified against base commit 90a1a94)

The following counts are source references with the import line excluded. They are not a claim that these routes have been migrated:

| File | Legacy Admin-protected routes | Other legacy-protected routes |
|---|---:|---:|
| `server/routers/platform.ts` | 22 | 10 |
| `server/_core/systemRouter.ts` | 1 | 0 |
| `server/routers/retailer.ts` | 0 | 19 |
| **Total inventoried** | **23** | **29** |

Additional legacy auth touchpoints:
- `server/routers.ts`: `auth.me` returns the legacy `ctx.user`; logout clears the legacy session cookie.
- `client/src/App.tsx`: both Admin routes are gated through `auth.me`; Admin Login calls Manus `startLogin('/admin')`.
- `client/src/main.tsx`: the global unauthorized handler still calls Manus `startLogin()`.
- `client/src/const.ts`: creates the Manus OAuth redirect and state cookie.
- `server/_core/app.ts` and `server/_core/oauth.ts`: register and implement the Manus callback.
- `server/_core/context.ts`: verifies legacy and Supabase identities independently; this is intentional during the transition.
- `server/_core/trpc.ts`: legacy `protectedProcedure` and `adminProcedure` still require `ctx.user`.

Interpretation:
- The frontend's Supabase sign-in UI is not equivalent to a fully Supabase-backed workspace. The Retailer router still has 19 protected procedures on the legacy identity.
- The platform router has 10 additional non-admin legacy-protected procedures as well as 22 Admin-protected procedures.
- The system notification route also uses legacy Admin authorization.
- Therefore, the cutover cannot be completed by changing only the Admin route gate or deleting OAuth files. The protected data operations must be migrated with their authorization and tenant/store scoping.
- The existing `context.test.ts` and `supabase-auth.test.ts` verify independent identity handling and Supabase token validation, but they do not yet provide end-to-end coverage for every route listed above.


## Day 1–2 execution record (2026-12-14)

### Day 1 — baseline and risk audit

- [x] Confirmed the source branch and base commit; this branch is isolated from the base and contains no application-code changes.
- [x] Counted and classified the legacy protected route surface: 23 Admin-protected and 29 other protected procedures.
- [x] Identified the Admin UI and global unauthorized-handler dependencies on Manus OAuth.
- [x] Confirmed the live Supabase project has no Admin profile and that no verified legacy-ID ↔ Supabase-UUID mapping exists.
- [x] Checked the live profile role column privileges. The authenticated role cannot update `profiles.role`; no self-promotion vulnerability was established by the row policy alone.
- [x] Recorded the fail-closed Admin transfer design and staged cutover gates.

### Day 2 — verification and safe implementation boundary

- [x] Added this reviewed migration plan and route inventory to the feature branch.
- [x] Verified GitHub Actions run `49203952053` for commit `116cdcae92e18629ed20428459bb19e2f8ff3c67`: **success**.
- [x] Verified both CI jobs completed successfully:
  - `Type-check, tests and build`: dependency install, TypeScript type-check, test suite, and application build all succeeded.
  - `Supabase migrations and procurement DB tests`: isolated local Supabase startup, replay of every repository migration from an empty database, database security regression tests, and clean shutdown all succeeded.
- [x] Reconfirmed the branch diff against `feature/workspace-anchor-supabase-preview-2026-12-12`: two commits ahead, zero behind, one documentation-only file changed.
- [x] No production deployment, PR merge, live database mutation, auth setting change, secret change, or role assignment was performed.

### Day 1–2 exit decision

**Completed:** repository/auth baseline audit, protected-route inventory, Admin migration safety design, migration plan, and successful CI verification.

**Not completed and not represented as complete:** actual Supabase Admin grant implementation, legacy-to-Supabase identity linking, migration of the 52 legacy-protected procedures, Admin UI cutover, end-to-end sign-in tests using real workspace identities, and Manus OAuth removal.

These are intentionally deferred because the current verified Admin identity is not yet linked to a Supabase UUID and the route data-access/tenant-scope migration must be implemented and tested together. The current green CI run validates the existing repository and migration suite; it does not prove the unfinished workspace cutover.


### Workspace-by-workspace authentication evidence (source inspection)

- **Customer:** the shared `SupabaseAuthProvider` manages the Supabase session; customer account/settings surfaces use the Supabase identity and user-scoped data access. This confirms a Supabase sign-in path exists, not that every customer API has been migrated.
- **Retailer:** Supabase-backed catalogue pages resolve active store and organization memberships and use caller-scoped Supabase queries. The legacy Retailer tRPC router still uses `protectedProcedure` and therefore requires the legacy MySQL session. Retailer authentication is currently mixed.
- **Supplier:** the Supplier workspace reads active organization memberships through the caller's Supabase session and applies supplier/retailer organization-type checks in the UI, with database RLS still required as the enforcement boundary. This does not prove every supplier mutation or purchase-order path is fully authorized end-to-end.
- **Admin:** the homepage has a separate Admin Portal entry. Both Admin routes are gated by legacy `auth.me`; the Admin Login button starts Manus OAuth. Admin API procedures still use the legacy `adminProcedure`. Admin has not been migrated to Supabase.
- **Shared client transport:** the tRPC client attaches Supabase auth headers through `getTrpcAuthHeaders`, while legacy session cookies are still sent with requests. Server context verifies the two identities independently.
- **Global unauthorized handling:** the client still starts Manus OAuth for the legacy unauthenticated error. Removing this handler before route migration would cause existing legacy-protected flows to fail.

### Correct Day 1–2 completion boundary

The Day 1–2 target is complete as an **audit, architecture decision, dependency inventory, and baseline verification**. It is not an implementation or launch milestone. The evidence above confirms that the three user workspaces do not yet share one complete backend authorization model and that Admin remains dependent on Manus/legacy identity. No claim of end-to-end workspace login testing is made from source inspection alone.
