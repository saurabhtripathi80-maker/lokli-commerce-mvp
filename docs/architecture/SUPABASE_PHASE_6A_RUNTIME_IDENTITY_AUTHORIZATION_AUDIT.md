# Lokli Phase 6A — Runtime Identity, Authorization & PostgreSQL Migration Audit

**Branch:** `feature/supabase-auth-foundation`  
**Scope:** Server runtime, auth flow, tRPC routers, legacy Drizzle layer, retailer scope and client auth transport.  
**Status:** Audit/documentation only. No application code, database schema, user data or login settings changed.

## Executive result

The current app cannot safely switch to Supabase Auth yet. Its request context and nearly every protected business operation still depend on a legacy Manus session and a numeric MySQL user ID.

The Phase 4/5 Supabase organization/store tables are currently not wired into application authorization. This is especially important now that Lokli supports multiple organization owners and store-scoped owners/sub-owners.

## Verified runtime path

1. Client sends the Manus session cookie; a preview fallback reads `manus-cookie` from browser sessionStorage and forwards it as a Bearer token.
2. `server/_core/sdk.ts` verifies an app-signed HS256 session containing Manus `openId`, `appId` and name.
3. `authenticateRequest()` resolves the account with `db.getUserByOpenId(openId)`, and may call `db.upsertUser()`.
4. `server/_core/context.ts` exposes the legacy Drizzle `User` object as `ctx.user`.
5. tRPC protected routes and data helpers pass `ctx.user.id` as a numeric legacy user ID.
6. `server/db.ts` uses `drizzle-orm/mysql2`; `drizzle/schema.ts` uses `mysql-core`; `drizzle.config.ts` uses the MySQL dialect.
7. `package.json` has `mysql2`, no Supabase JS client dependency, and a `db:push` script that invokes Drizzle migrations.

The application has not yet moved its live business-data runtime to Supabase PostgreSQL. The MySQL driver is legacy application code; do not point it at Supabase PostgreSQL.

## Main findings and blockers

### P0 — Identity and database cutover

- `users.id` is numeric and `users.openId` is the Manus subject.
- `platformProfiles.userId`, `workspaceMemberships.userId`, customer cart ownership, notifications, POS cashier IDs, audit actor IDs, loyalty beneficiary IDs and other records depend on numeric IDs.
- Supabase `profiles.id` is UUID. There is no verified mapping table or dual-identity context.
- Do not replace numeric IDs with fabricated UUIDs or link users by matching email alone.
- Do not switch login until PostgreSQL data, identity links, route authorization and rollback are tested.

### P0 — Multi-store membership model is not wired into the app

- `platformProfiles` has a unique user row containing one `companyId` and one `storeId`.
- `requireRetailerScope(userId)` joins that one profile and returns only one store.
- `retailerAccess.ts` does not query the new Supabase `organization_memberships` or `store_memberships`.
- Existing `workspaceMemberships` is legacy MySQL and is not the source of truth for new Supabase roles.
- Consequently, the database now supports multiple owners and store assignments, but the application does not yet support a person switching between multiple authorized stores or organizations.

Required target: resolve active organization memberships first, then active store memberships; allow the user to select only from stores returned by server-side authorization. Never accept a company/store scope from the browser without verifying membership on every request.

### P0 — Unscoped production write endpoints

- `network.createProductionBatch` is only `protectedProcedure`; the request supplies `companyId` and the route forwards it without verifying the user's membership in that organization.
- `network.updateProductionStage` is only `protectedProcedure`; it accepts a batch ID without verifying ownership or scoped role.
- These are legacy manufacturer-production features, inconsistent with the current Lokli scope (Supplier Network, no production/warehouse module for now). They must be retired or redesigned as supplier-network operations before a public pilot; do not expose them unchanged.

### P1 — Broad public endpoints require data classification and protection

- `network.overview` is public while returning combined demand, inventory, order, payment and delivery metrics.
- `network.orderStatus` is public and looks up by order reference; verify exactly which customer/store fields it returns and add a secure customer verification mechanism before exposing personal order data.
- Shopify cart endpoints in `commerce.cart` are public and accept cart IDs from callers. Their ownership and continued need must be reviewed.
- Public `recordDemand` is a write endpoint and needs rate limiting, abuse controls and input validation beyond schema shape.
- The current Shopify adapter and Shopify product/order fields remain in the codebase, despite the Lokli direction to remove Shopify. Native Lokli marketplace/cart paths also coexist. This needs a deliberate deprecation plan, not a blind deletion.

### P1 — Long-lived browser session transport

- The Manus session is HS256-signed by the app and currently configured for up to one year.
- The preview fallback stores a session token in browser `sessionStorage` and sends it in an Authorization header.
- Before cutover, define shorter session lifetimes, refresh/revocation behaviour, secure cookie policy, and remove the preview token fallback from production builds.
- Keep signing secrets server-only and rotate/revoke sessions as part of the migration.

### P1 — Authorization is coupled to legacy role fields

- `adminProcedure` checks `ctx.user.role === 'admin'` from the legacy user row.
- `upsertUser()` grants admin based on the server-side `OWNER_OPEN_ID` match; do not copy this role into user-editable metadata.
- Retailer permissions currently come from legacy `platformProfiles`, not Supabase organization/store membership roles.
- Final authorization must be based on trusted server-side platform grants and active organization/store membership records, not client-selected role labels or profile metadata.

### P2 — PostgreSQL incompatibilities are widespread

- `drizzle/schema.ts` contains 55 MySQL table definitions and MySQL-specific types.
- `server/db.ts` contains roughly 44 exported data helpers and uses MySQL-specific upsert/returning patterns such as `onDuplicateKeyUpdate()` and `$returningId()`.
- `server/loyalty.ts` and `server/routers/platform.ts` also perform direct Drizzle queries, so changing only `server/db.ts` is insufficient.
- `drizzle/relations.ts` is empty and the legacy schema has no explicit relational definitions.
- MySQL migration files are not PostgreSQL migrations. Do not run `pnpm db:push` against the Supabase project.

## Migration work plan

### Phase 6B — Complete route and data ownership matrix
- Inventory every router procedure and classify public/read/write/admin/customer/store/supplier scope.
- For each write, document actor, organization, store, target row and permission needed.
- Mark endpoints to retire: manufacturer production and Shopify cart/catalog integrations, after confirming no required native Lokli functionality depends on them.
- Add negative authorization tests for cross-store and cross-organization access.

### Phase 7 — PostgreSQL schema and data migration
- Translate the canonical data model to PostgreSQL/UUID with explicit foreign keys and indexes.
- Preserve old numeric IDs as legacy reference columns during transition.
- Add proper customer address, checkout, store order, payments and ledger relationships before migrating dependent flows.
- Migrate data with reconciliation counts and rollback snapshots; do not use MySQL migrations as PostgreSQL DDL.

### Phase 8 — Identity bridge and server context
- Verify the supported identity-provider path.
- Link only after proof of both identities.
- Introduce server context containing canonical `authUserId` and optional `legacyUserId` during compatibility.
- Resolve organization/store memberships server-side and enforce RLS.

### Phase 9 — Feature-by-feature cutover
- Convert auth, profile, organization onboarding, store switching, customer cart, checkout, retailer operations, supplier network, wallet/loyalty and admin routes.
- Test role matrix and cross-tenant isolation.
- Retire old Manus/numeric compatibility only after all required routes pass.

## Important acceptance tests

1. One user can own/join multiple retailer organizations.
2. One organization can have multiple active owners.
3. One organization can contain multiple stores.
4. One user can be owner/sub-owner of multiple stores with different roles.
5. A store manager can never read or mutate another store's private data.
6. A customer cannot access another customer's cart, address or order.
7. A supplier sees only the purchase orders and catalogue relationships explicitly shared with it.
8. Removing a membership immediately blocks new requests, subject to token/session freshness controls.
9. No browser-supplied numeric user ID can impersonate another account.
10. Admin-only actions require a trusted platform-admin grant.

## Files reviewed

- `server/_core/sdk.ts`
- `server/_core/context.ts`
- `server/_core/trpc.ts`
- `server/_core/oauth.ts`
- `server/_core/cookies.ts`
- `server/_core/retailerAccess.ts`
- `server/_core/retailerOnboarding.ts`
- `server/routers.ts`
- `server/routers/commerce.ts`
- `server/routers/network.ts`
- `server/routers/retailer.ts`
- `server/routers/platform.ts`
- `server/loyalty.ts`
- `server/db.ts`
- `drizzle/schema.ts`
- `drizzle/relations.ts`
- `drizzle.config.ts`
- `package.json`
- `client/src/main.tsx`
- `client/src/App.tsx`

## Change log

- Audit and this document only.
- No code was modified.
- No database migration was applied.
- No Supabase Auth user or identity mapping was created.
- Existing Manus login remains unchanged.
