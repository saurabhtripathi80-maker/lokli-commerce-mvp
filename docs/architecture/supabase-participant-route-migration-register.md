# Supabase migration inventory: participant and retailer protected routes

Checkpoint: 2026-12-14
Branch: `feature/supabase-unified-auth-no-manus-2026-12-14`
PR: #50 (Draft; unmerged)

## Why this inventory matters

The Company Admin migration register covers 23 legacy Admin-gated procedures. Separately, the participant/retailer application still has 29 routes guarded by the legacy `protectedProcedure` and backed by a MySQL `ctx.user`. These routes are not Company Admin APIs and must not be moved behind Company Admin grants. They must be migrated to canonical Supabase user identity plus the existing organization/store membership and RLS boundaries.

The verified identity-link bridge is transitional compatibility only. It does not make new Supabase-only accounts fully independent of the legacy MySQL identity system.

## Inventory: platform participant routes (10)

| Route | Existing behavior | Required migration guardrail |
|---|---|---|
| `platform.addressSearch` | Geocoding lookup | Supabase authenticated session; rate limit; no participant data access |
| `platform.notifications` | Reads notifications for `ctx.user.id` | Resolve recipient from verified Supabase identity; own-user only |
| `platform.markNotificationRead` | Marks one notification read | Enforce notification recipient ownership in SQL/RPC |
| `platform.markAllNotificationsRead` | Marks caller's notifications read | Enforce recipient ownership in SQL/RPC |
| `platform.notificationCounts` | Reads per-user alert counts | Own-user only; server-derived identity |
| `platform.saveNotificationCounts` | Writes per-user alert counts | Own-user only; validate allowed keys and idempotency |
| `platform.customerRewardNotifications` | Reads reward notifications for caller | Own-user only; avoid leaking another customer's data |
| `platform.configurePartnerRule` | Configures loyalty partner rule | Verify active retailer/org role and beneficiary relationship; audit |
| `platform.customerLoyalty` | Reads customer loyalty summary | Verify customer identity and linked store/customer relationship |
| `platform.redeemLoyalty` | Creates loyalty redemption | Verify beneficiary ownership, eligible item and balance atomically; idempotency |

## Inventory: retailer workspace routes (19)

| Route | Existing behavior | Required migration guardrail |
|---|---|---|
| `retailer.myRole` | Reads caller's retailer membership role | Replace MySQL user lookup with active Supabase org/store membership; never accept role from client |
| `retailer.assortment` | Reads store assortment | Enforce selected active store membership and RLS |
| `retailer.saveAssortment` | Saves store assortment | Enforce store membership, product provenance and write permission in DB |
| `retailer.clearAssortment` | Clears assortment | Restrict to authorized store role; audited destructive operation |
| `retailer.storeCatalogueOffers` | Reads store catalogue offers | Enforce active store membership and store scope |
| `retailer.saveStoreCatalogueOffer` | Saves store catalogue offer | Enforce store-scoped write permission and validation |
| `retailer.dashboardSnapshot` | Reads retailer dashboard metrics | Scope every aggregate to selected authorized store/org |
| `retailer.inventoryBalances` | Reads inventory balances | Store-scoped; preserve batch/expiry and stock privacy rules |
| `retailer.purchaseRecommendations` | Reads purchasing recommendations | Scope to authorized store and supplier relationship |
| `retailer.purchaseOrders` | Reads purchase orders | Enforce active retailer organization/store participant checks |
| `retailer.generatePurchaseOrder` | Creates purchase order | Validate supplier relationship, store, assortment, price and idempotency |
| `retailer.confirmPurchaseOrder` | Confirms PO | Verify authorized retailer role and allowed state transition |
| `retailer.updatePurchaseOrderStatus` | Updates PO status | Enforce state machine, actor role, supplier/retailer party and audit |
| `retailer.receiveStock` | Receives PO stock | Preserve GRN, batch, expiry, invoice and inventory ledger invariants |
| `retailer.posTransactions` | Reads POS transactions | Store-scoped; protect customer and payment details |
| `retailer.offers` | Reads retailer offers | Store-scoped; no cross-store offer disclosure |
| `retailer.createPromotion` | Creates promotion | Store role permission, dates/discount validation and audit |
| `retailer.completePosSale` | Completes POS sale | Atomic stock/payment/ledger operations; idempotency and open-shift controls |
| `retailer.refundPosSale` | Refunds POS sale | Refund permission, payment reconciliation, reason, state checks and audit |

## Migration sequencing

1. **Canonical identity helper:** create a server-only helper that resolves a Supabase UUID to an active profile and membership context. Do not accept user IDs, role names, store IDs or organization IDs as proof of authority.
2. **Read-only participant routes:** notifications, address lookup, membership role and scoped dashboard/catalogue reads. Validate self-only and store/org scoping.
3. **Retailer write routes:** assortment, offers, promotions, purchase orders. Keep existing state machines and use Supabase RPCs/RLS for enforcement.
4. **Inventory/POS/financially sensitive routes:** stock receipt, POS sale, refunds and loyalty redemption. Migrate only with transaction-level tests for stock, batch, ledger, payment, idempotency and authorization invariants.
5. **Remove transitional legacy context:** only after every consumer has moved to Supabase identity and no active client depends on the legacy cookie or MySQL `ctx.user`.

## Mandatory acceptance tests

- Supabase-only participant can use only their own permitted routes.
- No session, expired session, malformed session and revoked membership are denied.
- A customer cannot call retailer operations.
- A retailer cannot read or mutate another store without active membership.
- Multiple-store owners can select only stores with active membership; no arbitrary store ID is trusted.
- Cross-organization supplier/retailer relationships are checked at the database boundary.
- Stock, GRN, batch expiry, POS, refund, loyalty and payment ledgers remain atomic and idempotent.
- Legacy cookie alone does not silently override a valid linked Supabase identity.
- Company Staff identity never resolves into a participant profile or store/org membership.
- Existing flows are regression-tested before each legacy fallback is removed.

## Current status

- Confirmed from `server/routers/platform.ts`: 10 participant routes were in the legacy `protectedProcedure` inventory.
- Confirmed from `server/routers/retailer.ts`: 19 retailer `protectedProcedure` routes remain in the legacy inventory.
- Total inventory: 29 non-Admin routes, separate from the 23 legacy Admin-protected routes.
- **Migrated: 1 of 29.** `platform.addressSearch` now uses `supabaseProtectedProcedure`; it requires a verified Supabase session and does not require or consume the legacy MySQL `ctx.user`. Regression tests cover rejection of a legacy-only session and success for a Supabase-only participant. The endpoint is a rate-limited geocoding lookup and does not read participant/store records.
- **Remaining: 28 of 29.** The other 9 platform routes and all 19 retailer routes still require route-by-route Supabase identity and canonical data-source migration. They are not declared migrated.
- Supplier workspace uses direct Supabase queries/RPCs and is not included in this tRPC route count; its RLS and authenticated runtime paths still require E2E verification.
- No live migration, secret change, account link, PR merge or production deployment is authorized by this register.


## 2026-12-15 live-schema compatibility check (read-only)

A read-only inspection of the connected `lokli-dev` project confirmed that `public.user_notifications` exists and has a caller-owned RLS boundary:

- Columns: UUID `id`, UUID `recipient_user_id`, `notification_type`, optional UUID `store_id`, optional UUID `store_order_id`, optional UUID `source_event_id`, `title`, `body`, `target_path`, `created_at`, nullable `read_at`.
- SELECT policy restricts rows to `recipient_user_id = auth.uid()`.
- UPDATE policy restricts both the existing and resulting row to `recipient_user_id = auth.uid()`.
- `organization_memberships` and `store_memberships` also exist with self/manager RLS policies; their presence alone does not establish the current user's membership.

**Compatibility blocker for the next participant migration:** the existing MySQL `platform.notifications` response uses numeric notification IDs, `targetHref`, `targetLabel`, integer `isRead`, and `createdAt`. The Supabase table uses UUID IDs, `target_path`, and nullable `read_at`, and has no `target_label`. The existing mutation input is a positive integer. A direct backend swap would break the client contract and could produce unsafe ID coercion. Therefore the three notification procedures (`notifications`, `markNotificationRead`, `markAllNotificationsRead`) were **not** switched in this checkpoint.

**Safe next implementation sequence:** introduce an explicitly versioned Supabase notification contract (UUID IDs, `targetPath`, `readAt`), update every notification consumer and mutation input together, add Supabase-only / no-session / cross-user RLS tests, then switch all three procedures as one atomic branch change. Do not add a fallback that accepts a caller-supplied recipient UUID or a legacy numeric ID.

The schema and policy inspection was read-only. No live migration, policy, row, account, or project setting was changed.


## 2026-12-15 notification UI and RLS regression coverage
- Confirmed the active Customer and Retailer top bar uses `SupabaseNotificationCenter`, which reads `public.user_notifications` directly with the signed-in Supabase client, filters by the authenticated user's own ID, subscribes to realtime inserts, and marks rows read using UUID IDs and `read_at`.
- The old tRPC `platform.notifications`, `markNotificationRead`, and `markAllNotificationsRead` procedures still exist for the legacy notification contract. They were not deleted or changed because repository-wide usage has not yet been proven absent and the legacy credit/reward notifications still write to the MySQL table. Keep those paths separate until every caller and event producer is migrated.
- Added `supabase/tests/user_notifications_recipient_rls.test.sql` (8 pgTAP assertions) to guard RLS enabled, authenticated-only SELECT, no anonymous SELECT, read_at-only UPDATE privileges, immutable recipient/content columns, and recipient-bound SELECT/UPDATE policies.
- The new SQL test is branch-only. CI must pass clean migration replay and the database test suite before considering the coverage verified. Runtime tests with two authenticated users and actual notification rows remain an acceptance gate.
