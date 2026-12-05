# Supabase PostgreSQL Phase 2 — Dependency & Migration Audit

**Branch:** `feature/supabase-auth-foundation`  
**Audit status:** source inspection complete for schema, database layer, core routers and auth adapter. This is an inventory/design artifact only; no commerce schema or application runtime was changed.

## 1. Executive findings

- The Drizzle schema defines **55 MySQL tables** using `drizzle-orm/mysql-core`.
- `server/db.ts` contains **53 exported async functions** and uses `drizzle-orm/mysql2`.
- The current schema contains **zero explicit Drizzle foreign-key declarations** (`.references(...)`). Relationships are therefore largely implicit in integer columns and application queries; the PostgreSQL conversion must add reviewed foreign keys and indexes rather than blindly copying the current schema.
- The current database layer relies on MySQL-specific behavior: `affectedRows`, `$returningId()`, `onDuplicateKeyUpdate`, MySQL `LIKE` patterns and mysql2 result shapes.
- The app's request identity is still a Manus OAuth session with `openId` and a numeric `users.id`; Supabase Auth uses UUID identities. The current app must not be switched to Supabase Auth until the identity mapping and all protected procedures are converted and tested.
- The code has both the newer native multi-store cart/catalog path and older Shopify-backed product/cart routes. These must be separated and retired in a controlled way.

## 2. Existing table inventory (55)

| Domain | Existing tables |
|---|---|
| Identity & tenancy | `users`, `platformProfiles`, `workspaceMemberships`, `companies`, `stores`, `networkOrganizations` |
| Product catalogue & offers | `commerceProducts`, `productCategories`, `productSkus`, `retailerAssortments`, `storeProductOffers`, `retailOffers` |
| Native customer commerce | `customerCarts`, `customerCartStores`, `customerCartLines`, `nativeCheckoutGroups`, `nativeStoreOrders`, `nativeStoreOrderLines` |
| Legacy/shared commerce events | `commerceOrders`, `paymentEvents`, `deliveryEvents`, `demandEvents` |
| Supplier & procurement | `supplierCatalog`, `purchaseOrders`, `purchaseOrderLines`, `productionBatches`, `qualityLabTests`, `inventorySignals` |
| Retailer operations & POS | `retailCustomers`, `posSessions`, `posTransactions`, `posTransactionLines`, `retailerInventoryBalances`, `posRefunds` |
| Finance & benefits | `ledgerEntries`, `walletAccounts`, `walletTransactions`, `loyaltyAccounts`, `loyaltyPrograms`, `loyaltyBalances`, `loyaltyTransactions`, `loyaltyPartnerRules`, `loyaltyRedemptionItems`, `loyaltyRedemptions`, `creditFacilityRequests` |
| Platform, analytics & operations | `platformNotifications`, `platformAlertCounts`, `supportTickets`, `auditLogs`, `aiSignalOutcomes`, `analyticsSnapshots`, `analyticsExports`, `operationsNodes`, `smartDispatches`, `aiForecasts` |

**Product direction applied to the target design:** Customer + Retailer remain the core marketplace roles; Supplier Network replaces the Manufacturer-facing identity and terminology; no warehouse module is to be introduced now. Supplier catalogue, procurement and the previously requested production/batch capability should be modelled as supplier-network capabilities, not as a separate Manufacturer user role. Wallet, loyalty and group-buying remain in scope for both retailers and customers. Group buying currently appears as an offer type, so its lifecycle and contribution/threshold logic still need a proper domain model.

## 3. Database function → table → router map

| Backend functions | Main tables touched | Current caller |
|---|---|---|
| `listPlatformNotifications`, `markPlatformNotificationRead`, `markAllPlatformNotificationsRead` | `platformNotifications` | `platform.ts` |
| `getAdminControlTowerSnapshot` | users, orders, profiles, companies, stores, SKUs, notifications, support tickets | `platform.ts` |
| `listAdminCatalog`, `listAdminLocalBrands` | products, categories, SKUs, companies | `platform.ts` |
| `recordAuditLog`, `listRecentAuditLogs` | `auditLogs` | `platform.ts` |
| `recordAiSignalOutcome`, `listAiSignalOutcomes` | `aiSignalOutcomes` | `platform.ts` |
| `listAdminSuppliers` | companies, SKUs, assortments, supplier catalog | `platform.ts` |
| `recordDemandEvent`, `getDemandMetrics`, `listRecentDemandEvents` | `demandEvents` | `network.ts` |
| `getInventorySignals` | `inventorySignals` | `network.ts` |
| `getOrderMetrics`, `listRecentOrderActivity`, `getOrderByReference` | `commerceOrders` | `network.ts` |
| `getPaymentMetrics` | `paymentEvents` | `network.ts` |
| `getDeliveryMetrics` | `deliveryEvents` | `network.ts` |
| `listRetailerInventoryBalances` | inventory signals, retailer inventory balances | `retailer.ts` |
| `createRetailerPurchaseOrder`, `listRetailerPurchaseOrders`, `updateRetailerPurchaseOrderConfirmation`, `updateRetailerPurchaseOrderStatus`, `receiveRetailerPurchaseOrder` | purchase orders/lines, companies, inventory, notifications, audit log | `retailer.ts` |
| `getRetailerPurchaseRecommendations`, `getRetailerDashboardSnapshot` | inventory, supplier catalog, procurement, POS, payment/delivery events | `retailer.ts` |
| `createRetailerPosSale`, `listRetailerPosTransactions`, `refundRetailerPosSale` | POS sessions/transactions/lines/refunds, commerce orders, payments, ledger, inventory, audit log | `retailer.ts` |
| `createRetailerOffer`, `listRetailerOffers`, `listRetailerStoreOffers`, `saveRetailerStoreOffer` | retail offers, store offers, SKUs, assortments, products | `retailer.ts` |
| `listPublishedManufacturerCatalog`, `listRetailerAssortment`, `saveRetailerAssortment`, `clearRetailerAssortment`, `getRetailerMembershipRole` | catalogue, assortments, workspace memberships | `retailer.ts` |
| `listActiveMarketplaceStores`, `listMarketplaceStoreCatalog` | companies, stores, products, categories, SKUs, offers, inventory | `commerce.ts` |
| `getNativeCustomerCart`, `addNativeCustomerCartItem`, `setNativeCustomerCartItemQuantity`, `removeNativeCustomerCartItem` | carts, cart stores, cart lines, stores, SKUs, offers, inventory | `commerce.ts` |
| `listManufacturerProductionBatches`, `createManufacturerProductionBatch`, `updateManufacturerProductionStage`, `getManufacturerProductionSummary` | `productionBatches` | `network.ts` |
| `upsertUser`, `getUserByOpenId` | `users` | Auth SDK / user lifecycle (not a router call) |

Additional direct Drizzle access exists inside `server/routers/platform.ts` and `server/loyalty.ts`. These bypass the shared database helper layer and must be included in the migration, not missed by a search limited to `server/db.ts`.

## 4. Critical migration risks

### A. Identity and role model
- Current app users are numeric `users.id`; `profiles.id` in Supabase Auth is UUID.
- `platformProfiles.userId`, workspace memberships, customer links, notifications, POS cashier references and order customer references need an explicit identity strategy.
- Never cast UUIDs to integers, use a placeholder ID, or authorize by user-editable metadata.
- Keep the existing Manus session until UUID mapping, session validation and authorization tests are complete.
- Core roles should be Customer, Retailer, Supplier Network and Admin; internal retailer staff roles can remain scoped workspace permissions.

### B. Tenant boundaries and multi-store privacy
- A customer cart is a parent record with store-specific membership and line records.
- Checkout should create one parent checkout group and one child order per store.
- A retailer must only read its own store order, line items, customer fulfilment fields, and store operations. A retailer must not read another retailer's cart lines, pricing configuration, customer list or ledger.
- Customer reads should be limited to their own cart and checkout group/orders.
- Enforce these rules in both server authorization and Postgres RLS. Do not rely only on frontend filtering.
- Composite constraints should ensure each cart line's store matches its cart-store membership, and each order line's store matches its parent store order.

### C. Relational integrity
- The current Drizzle schema declares no explicit foreign keys. The migration must define the actual relationships for users/profiles, companies/stores, products/SKUs, store offers, carts, checkout groups/orders/lines, POS, procurement, ledgers, wallet and loyalty.
- Add uniqueness and check constraints for business invariants (positive quantities, nonnegative monetary amounts where applicable, idempotency keys, one active cart per customer, one store order per checkout/store).
- Use integer minor units for INR monetary values consistently; avoid floating-point money.

### D. Shopify retirement
- Shopify is still a live code dependency: `commerce.ts` exposes Shopify-backed products, collections and legacy cart procedures; `network.ts` uses Shopify product listing; `server/_core/shopify.ts` and `shopifyNormalize.ts` implement the adapter; `scripts/shopify-probe.runner.ts` and the `shopify:probe` package script remain.
- Schema fields still include `shopifyProductId`, `shopifyOrderId`, `shopifyLocationId`.
- Native marketplace catalogue and native customer cart functions already exist alongside the legacy endpoints. Migration should first move every UI caller to the native store catalogue/cart, then retire Shopify procedures, adapter, normalizer, environment variables, probe script and Shopify-only columns in a later cleanup migration.
- Do not drop Shopify columns until code and data usage have been verified. Do not delete or break the native multi-store cart.

### E. Manufacturer → Supplier Network
- Manufacturer terminology remains in schema enums, `network.ts`, `retailer.ts`, admin metrics and production functions.
- Replace the role and labels with Supplier Network concepts while preserving supplier catalogue, purchase orders, supplier payables, quality information and production-batch capability that was requested earlier.
- Do not create warehouse tables/modules in this phase. Existing `operationsNodes`/dispatch concepts require a separate scope review before reuse.

### F. Ledger separation
- Customer Khata, supplier payables, wallet balances/transactions and loyalty points/transactions must remain separate ledgers with their own source references and audit trails.
- Avoid treating wallet, Khata and loyalty as one balance field.
- Group-buying needs dedicated campaign/participant/contribution/order linkage and idempotent completion rules; an enum label alone is not a complete feature.

## 5. PostgreSQL conversion requirements

1. Replace MySQL Drizzle schema imports with PostgreSQL-compatible types and enums; use UUID identity references where tied to Supabase Auth.
2. Replace MySQL driver/configuration with a PostgreSQL-supported connection strategy. Pin package versions and keep lockfile changes reviewed.
3. Rewrite MySQL-only insert/update/result handling (`$returningId`, `affectedRows`, upsert behavior) using PostgreSQL `RETURNING` and explicit conflict handling.
4. Use parameterized queries and PostgreSQL-compatible case-insensitive search where required; verify every raw SQL fragment.
5. Add explicit FK constraints, indexes, uniqueness, check constraints and transaction boundaries.
6. Enable RLS on every exposed public table. Policies must use the actual user/store/company membership model, not a blanket `auth.uid() = user_id` template.
7. Protect views with `security_invoker` where applicable; keep privileged functions minimal and avoid public SECURITY DEFINER endpoints.
8. Generate migrations in the repository, review them, apply only to the `lokli-dev` Supabase project, then verify schema and RLS. Production is out of scope.

## 6. Recommended implementation sequence

| Step | Work | Gate |
|---|---|---|
| 1 | Finalize target role/tenant model and UUID identity bridge | No auth switch yet |
| 2 | Design PostgreSQL table graph and constraints, domain by domain | Review all 55 tables |
| 3 | Create reviewed migration files for identity, tenancy and catalogue | Apply to dev only after review |
| 4 | Add store offers, native multi-store cart, checkout groups and store orders with RLS | Cross-store isolation tests pass |
| 5 | Convert supplier/procurement, POS/inventory, Khata, wallet, loyalty and group buying | Ledger and transaction tests pass |
| 6 | Convert analytics/notifications/admin and direct Drizzle call sites | Typecheck and integration tests pass |
| 7 | Switch app auth only after all routes use UUID-backed identity | Auth, role and tenant tests pass |
| 8 | Retire Shopify adapter/columns and legacy routes after native UI cutover | No remaining imports or data dependencies |

## 7. Safety rails

- Never run `pnpm db:push` or MySQL Drizzle migrations against Supabase PostgreSQL.
- Do not point `mysql2` at the Supabase Postgres connection string.
- Do not switch login to Supabase Auth while app authorization still expects Manus `openId` and numeric IDs.
- Do not expose service-role/secret keys to the browser.
- Do not create broad `authenticated` policies without tenant/ownership predicates.
- No production migration, paid service, or destructive cleanup is included in this audit.
- Supabase Data API table exposure must be explicitly checked; current Supabase changelog notes that newly created public tables are no longer automatically exposed by default. RLS and grants must both be reviewed.

## 8. Audit completion status

- [x] Confirm current MySQL driver and schema dialect.
- [x] Inventory all 55 Drizzle tables.
- [x] Inventory 53 exported database functions and map their main table usage/callers.
- [x] Identify direct Drizzle access outside the shared database helper.
- [x] Identify Shopify and Manufacturer remnants.
- [x] Confirm missing explicit foreign-key declarations in current Drizzle schema.
- [ ] Finalize target PostgreSQL DDL and RLS matrix.
- [ ] Implement and verify PostgreSQL schema migrations.
- [ ] Convert runtime DB layer and auth identity bridge.
- [ ] Pass tenant privacy, commerce, ledger, typecheck, build and integration tests.
