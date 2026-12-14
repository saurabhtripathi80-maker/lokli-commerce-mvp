# Company Admin legacy-route migration register

Checkpoint: 2026-12-14
Branch: `feature/supabase-unified-auth-no-manus-2026-12-14`
PR: #50 (Draft; unmerged)

## Purpose and safety rule

The old Admin UI has been retired, but its backend procedures are still callable by existing legacy Admin sessions. They must not be deleted or bulk-switched to the new middleware. Each route below currently uses `adminProcedure`, which authorizes the legacy MySQL user role. The replacement must use a verified Supabase session plus the private Company Admin grant, and must preserve the underlying business operation and data ownership.

The new Company Admin permission middleware is not a drop-in replacement for these routes: the route implementations still call MySQL/Drizzle helpers and frequently accept MySQL integer identifiers. A route is not migrated until its data source, actor identity, target ownership, audit event, permission, and regression tests are all migrated together.

## Route inventory (22 platform routes + 1 system route)

| Existing route | Existing operation / data path | Migration destination | Required guardrails |
|---|---|---|---|
| `platform.adminOrderOperations` | Read order operations via `listAdminOrderOperations()` | Company operations view | Read-only; define canonical order source and redact participant fields not needed for operations |
| `platform.adminModuleHealth` | Reports legacy DB configured state and timestamp | Company platform health | **MIGRATED:** requires a verified Company Admin Supabase session and `super_admin` role; exposes only configured boolean and check timestamp; never exposes credentials or connection strings |
| `platform.adminControlTower` | Aggregated snapshot via `getAdminControlTowerSnapshot()` | KPI/operations dashboard | Rebuild on canonical Supabase sources; document metric grain, period and units |
| `platform.adminCatalog` | Catalogue via `listAdminCatalog()` | Catalogue governance | Requires a separately enforced catalogue permission and audited changes; not currently grantable |
| `platform.adminLocalBrands` | Local brand list via `listAdminLocalBrands()` | Catalogue governance | Read scope and brand ownership must be explicit |
| `platform.adminSuppliers` | Supplier list via `listAdminSuppliers()` | Supplier operations | Use organization membership and tenant-aware data access |
| `platform.adminOffers` | Reads up to 100 `retailOffers` rows from Drizzle | Offer operations | Rebuild with tenant-aware source and explicit PII projection |
| `platform.adminRetailerOnboarding` | Onboarding candidates via `listRetailerOnboardingCandidates()` | Retailer operations | Resolve candidate identity from verified records; no email/phone-based identity linking |
| `platform.provisionRetailerMembership` | Writes retailer membership using MySQL user/company/store integer IDs | Retailer account provisioning | High-risk mutation; derive actor from grant, verify store/company relationship, enforce owner approval and audit before/after |
| `platform.adminCustomerAccountLinks` | Candidate list via `listCustomerAccountLinkCandidates()` | Customer account support | No inferred identity match; show only verified link evidence |
| `platform.provisionCustomerMembership` | Writes customer membership using MySQL user/customer integer IDs | Customer account provisioning | High-risk mutation; verify both records and ownership; actor/target audit and duplicate-link denial |
| `platform.adminAuditLogs` | Reads legacy audit log via `listRecentAuditLogs()` | Unified audit viewer | Preserve append-only semantics; separate legacy history from new Company Admin audit stream |
| `platform.adminAiSignalOutcomes` | Reads AI signal outcomes | Analytics / model governance | Read-only; define allowed fields and retention |
| `platform.recordAiSignalOutcome` | Writes AI signal outcome via `recordAiSignalOutcome()` | Analytics / model governance | Validate source and actor; prevent caller-supplied outcome spoofing; audit |
| `platform.recordAuditEvent` | Writes legacy audit log with actor from `ctx.user.id` | Unified audit service | Actor must come from verified Company Admin grant; caller cannot set actor identity or role |
| `platform.saveAnalyticsExport` | Persists export payload in `analyticsExports` | Analytics exports | Restrict export scope/size, protect participant data, use server-derived actor and retention policy |
| `platform.loyaltySummary` | Reads loyalty balance/history by beneficiary integer ID | Finance / loyalty support | Verify beneficiary linkage and least-privilege fields; no arbitrary cross-tenant lookup |
| `platform.requestCreditFacility` | Creates credit-facility request from caller-supplied issuer/beneficiary IDs | Finance workflow | Financially sensitive; verify issuer/beneficiary relationships and require maker-checker approval |
| `platform.creditFacilityRequests` | Reads credit-facility requests | Finance workflow | Dedicated finance permission; redact unnecessary personal/financial data |
| `platform.reviewCreditFacility` | Approves/rejects request and may notify customer | Finance workflow | Maker-checker separation, immutable reason, before/after audit and idempotency |
| `platform.updateRedemptionFulfillment` | Updates loyalty redemption fulfillment | Finance / fulfilment | Verify fulfilment authority and beneficiary; audit state transition and prevent invalid transitions |
| `platform.recentAnalyticsExports` | Reads export history for `ctx.user.id` | Analytics exports | Preserve actor ownership; do not widen to platform-wide exports without explicit permission |
| `system.notifyOwner` | Legacy Admin-only owner notification | Company operations notifications | Confirm actual consumers and recipient policy; server-controlled recipient and rate limits |

## Migration batches

1. **Read-only, low-risk first:** module health, order operations, control tower, audit reads, AI signal reads, supplier/offer/catalogue reads. These still require source migration and field-level privacy review; do not simply change middleware.
2. **Account operations:** retailer/customer onboarding and provisioning. Require canonical UUID references, verified target records, store/org relationship checks, idempotency and complete audit events.
3. **Financial and fulfilment mutations:** credit facility request/review, redemption fulfillment. Keep unavailable until maker-checker approvals, transition rules, and audit coverage are tested.
4. **Analytics writes/exports:** AI outcomes, audit events, export persistence/history. Actor identity must be derived server-side and payloads must be scoped and bounded.
5. **System notification:** inspect callers and preserve intended recipient semantics before changing authorization.

## Acceptance gate for every migrated route

- A valid Supabase session without a private Company Admin grant is denied.
- An active grant without the required permission is denied.
- A revoked grant is denied immediately on the next request.
- Actor UUID comes only from the verified session; no caller-supplied actor, role, or legacy user ID.
- Target IDs are resolved from canonical records and tenant/participant relationships are checked server-side.
- Mutations write append-only audit events with action, target, reason, and before/after state.
- Existing customer/retailer/supplier flows and their tenant boundaries remain unchanged.
- Unit, database security and authenticated integration tests cover allow, deny, cross-tenant, malformed input, replay/idempotency and revocation cases.

## Current status

Migration progress: **1 of 23 routes migrated** (health probe only). This is an API authorization migration, not a replacement of the underlying legacy database or a full Admin module migration.

- Inventory is confirmed from `server/routers/platform.ts` and `server/_core/systemRouter.ts`.
- `platform.adminModuleHealth` is migrated to `companyAdminProcedure` and restricted to `super_admin`; it exposes only a boolean configured status and timestamp. The remaining 21 platform routes and one system route still use the legacy Admin gate.
- The new Company Admin grant registry, audited staff management, KPI APIs and dispute APIs exist on the branch, but they do not yet replace these 23 routes.
- Do not remove Manus OAuth or the legacy Admin middleware until all legacy-protected consumers and account-linking paths have passed the acceptance gate.
- No live database migration, account grant, identity link, secret change, PR merge or production deployment is authorized by this document.


## 2026-12-15 Supabase order-source and authorization review (read-only)

The next low-risk candidate, `platform.adminOrderOperations`, was inspected but **not migrated**. Its current implementation calls the legacy MySQL `listAdminOrderOperations()` helper. The live Supabase project has canonical `public.store_orders` and `public.store_order_items` tables with UUID identifiers, store and organization references, customer identity, status/payment/billing fields, and order-line snapshots.

The existing live RLS policy on `store_orders` permits SELECT only when the caller is the order's customer or has the store-level `orders.read` permission. The corresponding order-item policy applies the same customer-or-store-member boundary. This correctly protects tenant data, but it does not provide platform-wide Company Admin access.

**Required before migrating this route:**
- Add a narrowly scoped Company Admin permission such as `operations.orders.read` to the private grant permission registry (do not reuse a participant's `orders.read` permission).
- Implement a server-only SECURITY DEFINER RPC that checks the active Company Admin grant and the exact permission on every call, returns only the minimum order-operation fields, bounds result size, and records an audit event for platform-wide access.
- Define whether customer-identifying fields are required for the operational use case; default to redacted/minimized fields.
- Add database tests for no session, participant-only session, Company Admin without permission, authorized Company Admin, revoked grant, and proof that the RPC does not expose OTP/proof metadata or unrelated customer profile fields.
- Add authenticated integration tests using at least two stores and customers to prove the permitted global operational view is intentional and does not widen participant-facing RLS.

Until those controls exist, changing only `adminOrderOperations` from `adminProcedure` to `companyAdminProcedure` would still call a legacy MySQL source and would not establish a safe Supabase data boundary. The route remains on the legacy gate. This is a deliberate security hold, not a completed migration.

The live schema and RLS review was read-only. No live policy, function, table, migration, row, grant, or account was changed.
