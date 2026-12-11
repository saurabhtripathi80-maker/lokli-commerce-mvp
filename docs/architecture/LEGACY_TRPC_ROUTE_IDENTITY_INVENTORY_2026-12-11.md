# Legacy tRPC Route Identity Inventory — 11 Dec 2026

## Scope and method
Static source inventory of `server/routers.ts`, `server/routers/retailer.ts`, `server/routers/platform.ts`, `server/_core/systemRouter.ts`, `server/_core/context.ts`, `server/_core/trpc.ts` and `server/_core/retailerAccess.ts` at integration candidate commit `0628e649a7d98c3e9b6dedeb5c4c1cbaf7a9bb28`.

This inventory is not a live endpoint scan or runtime authorization test. All procedures inherit the legacy `ctx.user` produced by `sdk.authenticateRequest(req)`; no Supabase access-token verification was found in the tRPC context.

## Root and system routes
| Procedure | Gate | Notes |
|---|---|---|
| `auth.me` | public | Returns legacy `ctx.user` or null. |
| `auth.logout` | public | Clears legacy session cookie. |
| `system.health` | public | Health response. |
| `system.notifyOwner` | admin | Legacy `ctx.user.role === 'admin'`. |

## Retailer router
All private entries use `protectedProcedure` and then resolve legacy numeric user/store/company scope using Drizzle helpers. `manufacturerCatalog` is intentionally public and read-only.

| Procedure | Gate | Tenant scope / observation |
|---|---|---|
| `myRole` | protected | Legacy user ID; caller may pass organizationId, default 1. |
| `manufacturerCatalog` | public | Published supplier catalogue read-only. |
| `assortment` | protected | `requireRetailerScope(userId)`, company-scoped. |
| `saveAssortment` | protected | Legacy retailer company scope. |
| `clearAssortment` | protected | Legacy retailer company scope. |
| `storeCatalogueOffers` | protected | Legacy retailer store scope. |
| `saveStoreCatalogueOffer` | protected | Legacy retailer store scope. |
| `dashboardSnapshot` | protected | Legacy retailer scope; inspect helper for store/company filtering during bridge design. |
| `inventoryBalances` | protected | Legacy retailer scope. |
| `purchaseRecommendations` | protected | Legacy retailer scope. |
| `purchaseOrders` | protected | Legacy retailer company scope. |
| `generatePurchaseOrder` | protected | Legacy retailer company scope. |
| `confirmPurchaseOrder` | protected | PO access asserted against retailer company. |
| `updatePurchaseOrderStatus` | protected | PO access asserted against retailer company. |
| `receiveStock` | protected | PO access asserted against retailer company; stock mutation path. |
| `posTransactions` | protected | Store scope and POS transaction-to-session store check. |
| `offers` | protected | Legacy retailer store scope. |
| `createPromotion` | protected | Legacy retailer store scope. |
| `completePosSale` | protected | POS transaction path; legacy retailer scope. |
| `refundPosSale` | protected | POS transaction path; legacy retailer scope. |

## Platform router
| Procedure group | Gate | Tenant / authority notes |
|---|---|---|
| `adminControlTower`, `adminCatalog`, `adminLocalBrands`, `adminSuppliers`, `adminOffers` | admin | Platform-wide legacy admin role. |
| `adminRetailerOnboarding`, `provisionRetailerMembership`, `adminCustomerAccountLinks`, `provisionCustomerMembership` | admin | Legacy admin authority provisions memberships in legacy onboarding path. |
| `adminAuditLogs`, `adminAiSignalOutcomes`, `recordAiSignalOutcome`, `recordAuditEvent` | admin | Platform audit/AI operations; audit actor comes from legacy user ID. |
| `addressSearch` | protected | Any legacy authenticated user; external geocoding lookup. |
| `notifications`, `markNotificationRead`, `markAllNotificationsRead`, `notificationCounts`, `saveNotificationCounts`, `customerRewardNotifications` | protected | User-ID-scoped notifications in legacy data store. |
| `saveAnalyticsExport`, `recentAnalyticsExports` | admin | Platform export path. |
| `loyaltySummary`, `requestCreditFacility`, `creditFacilityRequests`, `reviewCreditFacility`, `updateRedemptionFulfillment` | admin | Platform-wide loyalty/credit administration; review paths may notify customer account. |
| `configurePartnerRule` | protected | Calls legacy retailer scope and checks retail-customer access; store-scoped, but gate is generic authenticated rather than explicit retailer role. |
| `customerLoyalty`, `redeemLoyalty` | protected | Must inspect helper ownership and customer-vs-retailer identity mapping in E2E; generic legacy authenticated gate. |

## Confirmed structural risks / questions
1. **Single legacy identity at tRPC boundary:** every protected/admin route trusts the legacy Manus-authenticated Drizzle user, not the browser Supabase Auth session. A Supabase login does not automatically authorize these routes.
2. **Separate tenant authorities:** retailer procedures resolve scope through legacy `platformProfiles`, `companies`, `stores`; Supabase-native surfaces resolve Postgres organization/store memberships. Revocation parity is unproven.
3. **Generic protected gate:** platform `configurePartnerRule`, `customerLoyalty` and `redeemLoyalty` require only a legacy authenticated user at middleware level. Helper-level ownership must be verified; do not infer a vulnerability from the gate name alone.
4. **Admin boundary:** all admin routes use the legacy `User.role` field. Need explicit platform-admin mapping and tests before replacing this source.
5. **Organization default:** `retailer.myRole` defaults `organizationId` to 1; verify that this is intentional and not relied upon as an authorization boundary.
6. **Public `auth.me`:** intentionally public so unauthenticated callers receive null; verify response never leaks tokens/secrets and retain only if UI requires it.

## Migration/transition acceptance matrix
Before changing auth middleware, test at minimum:
- Supabase-only identity with no legacy user.
- Legacy-only identity with no Supabase identity.
- Explicitly linked identities for same human; mismatched linked identities must fail closed.
- Expired, revoked and suspended sessions/accounts.
- Active, suspended and removed organization/store membership.
- Retailer A attempting Retailer B catalogue, inventory, PO, POS and refund IDs.
- Customer attempting retailer-only mutation and loyalty operations.
- Staff roles and manager overrides.
- Platform admin, non-admin and stale admin role after revocation.
- Logout, refresh, API cookie/origin topology and CSRF protections.

## Next work
- Trace every called DB helper/RPC for ownership and scope enforcement; middleware inventory alone is not sufficient.
- Produce a route-to-helper-to-table/RPC matrix, including all indirect mutations.
- Decide the authoritative identity source and approved transitional compatibility model.
- Only then implement server-side Supabase token verification and membership resolution, behind tests and rollback. Do not remove Manus OAuth/Drizzle/MySQL in this audit.
