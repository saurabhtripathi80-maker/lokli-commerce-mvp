# Lokli PostgreSQL Phase 2 — Relationship & Runtime Dependency Audit

**Branch:** `feature/supabase-auth-foundation`  
**Status:** Audit snapshot; no runtime or database changes in this step.  
**Source reviewed:** `drizzle/schema.ts`, `drizzle/relations.ts`, `server/db.ts`, `server/routers/{commerce,network,retailer,platform}.ts`, `server/loyalty.ts`, `server/_core/{context,sdk}.ts`, and native multi-store cart/order migrations.

## 1. Executive findings

- The current Drizzle schema declares 55 MySQL tables. `drizzle/schema.ts` imports `mysql-core`; `server/db.ts` instantiates `drizzle-orm/mysql2`.
- `drizzle/relations.ts` is empty. The schema declarations do not encode Drizzle `references(...)` relationships. The SQL migrations and application code therefore need a separate verified relationship map before PostgreSQL DDL is authored.
- Runtime identity is still Manus OAuth: `users` is numeric-ID based and keyed by `openId`; the Supabase Auth foundation has UUID-based `profiles`. A deliberate identity bridge is required before any auth cutover.
- The app has four primary routers: commerce, network, retailer and platform. `platform.ts` and `loyalty.ts` perform direct Drizzle queries in addition to DB helper calls. Conversion must include these direct query paths, not just `server/db.ts`.
- Multi-store cart and split-order tables exist in the MySQL model, but the two SQL migrations do not declare foreign keys. PostgreSQL implementation must add verified constraints and enforce store isolation at the database/API boundary.
- Shopify and manufacturer vocabulary remains in the schema, server helper names, router APIs, tests and older product concepts. The agreed product direction is Supplier Network (not Manufacturer), no warehouse for now, and no Shopify dependency. These references need a compatibility/deprecation plan, not blind table deletion.

## 2. Existing 55-table inventory by domain

### Identity, tenancy and organizations
1. `users` — legacy Manus identity, numeric primary key.
2. `platformProfiles` — platform role and company/store association.
3. `workspaceMemberships` — user-to-organization membership and workspace role.
4. `companies` — organization records; currently includes manufacturer/brand/retailer/distributor types.
5. `stores` — retail locations owned by a company.
6. `networkOrganizations` — network participants; currently manufacturer/retailer roles.

### Product catalogue, offers and inventory
7. `commerceProducts` — product master; includes Shopify product ID.
8. `productCategories` — category tree.
9. `productSkus` — SKU/pack/price/barcode data.
10. `retailerAssortments` — retailer-company assortment selection.
11. `storeProductOffers` — store-specific selling offer and price.
12. `inventorySignals` — replenishment signals; owner role includes manufacturer.
13. `retailerInventoryBalances` — store-level stock balances.
14. `supplierCatalog` — supplier-to-product catalogue.

### Customer cart, checkout and commerce
15. `customerCarts` — customer-owned active cart.
16. `customerCartStores` — store membership within a customer's multi-store cart.
17. `customerCartLines` — SKU/offer lines scoped to a cart-store.
18. `nativeCheckoutGroups` — parent checkout for a multi-store purchase.
19. `nativeStoreOrders` — one child order per store.
20. `nativeStoreOrderLines` — store order line snapshots.
21. `commerceOrders` — legacy/other commerce order model.
22. `paymentEvents` — payment lifecycle events.
23. `deliveryEvents` — delivery lifecycle events.
24. `demandEvents` — catalogue/cart/checkout demand events.

### Retail customers, procurement and financial records
25. `retailCustomers` — store-local customer record and optional account link.
26. `purchaseOrders` — retailer-to-supplier purchase order.
27. `purchaseOrderLines` — purchase order items and receiving quantities.
28. `retailOffers` — company offers, including group-buying offer type.
29. `ledgerEntries` — mixed customer-credit and supplier-payable entries.
30. `walletAccounts` — wallet account.
31. `walletTransactions` — wallet transaction history.

### POS and store operations
32. `posSessions` — cashier/store shift.
33. `posTransactions` — POS sale header.
34. `posTransactionLines` — POS sale items.
35. `posRefunds` — POS refund records.

### Loyalty and credit facilities
36. `loyaltyAccounts` — legacy customer loyalty account.
37. `loyaltyPrograms` — issuer-specific loyalty program.
38. `loyaltyBalances` — beneficiary balance by program.
39. `loyaltyTransactions` — loyalty points ledger.
40. `loyaltyPartnerRules` — issuer/beneficiary earning rules.
41. `loyaltyRedemptionItems` — reward catalogue.
42. `loyaltyRedemptions` — reward redemption requests.
43. `creditFacilityRequests` — credit facility request/review.

### Platform, audit, analytics and AI/operations
44. `platformNotifications` — user notifications.
45. `platformAlertCounts` — per-user alert counters.
46. `supportTickets` — support workflow.
47. `auditLogs` — actor/action/entity audit trail.
48. `aiSignalOutcomes` — recommendation outcome feedback.
49. `analyticsSnapshots` — metric snapshots.
50. `analyticsExports` — generated exports.
51. `operationsNodes` — operational nodes; currently includes manufacturing/distribution types.
52. `smartDispatches` — node-to-node dispatch.
53. `aiForecasts` — SKU/node demand forecasts.
54. `productionBatches` — manufacturer production batches.
55. `qualityLabTests` — SKU/batch quality test records.

## 3. Verified runtime dependency map

| Runtime area | Current implementation entry points | Primary tables/helpers involved | PostgreSQL conversion concern |
|---|---|---|---|
| Login and identity | `server/_core/sdk.ts`, `server/_core/context.ts` | `users`, `upsertUser`, `getUserByOpenId` | Manus session and numeric user IDs remain active; map safely to Supabase UUID profiles. |
| Customer marketplace/cart | `server/routers/commerce.ts` | `stores`, catalogue/SKU/offer, `customerCarts`, `customerCartStores`, `customerCartLines`, `getNativeCustomerCart`, cart mutations | Verify authenticated customer ownership and store/offer/SKU consistency for every line. |
| Network/supplier operations | `server/routers/network.ts` | catalogue, inventory signals, order/payment metrics, production batch helpers | Router and helper names still expose manufacturer concepts; transition to Supplier Network without losing supplier procurement. |
| Retailer operations | `server/routers/retailer.ts` | store offers, inventory balances, purchase orders, POS, retailer membership/access helpers | Every operation must derive and validate store scope server-side; never trust a client-supplied store ID alone. |
| Admin/platform | `server/routers/platform.ts` | platform profiles, memberships, notifications, analytics, loyalty and credit tables | Contains direct Drizzle queries; all need conversion and explicit admin authorization. |
| Loyalty | `server/loyalty.ts` plus platform/retailer/customer routes | programs, balances, transactions, rules, redemption items/redemptions | Uses MySQL-specific insert/update result conventions and transactions; preserve idempotency and atomic balance changes. |
| Shared persistence | `server/db.ts` | approximately 40+ exported helper functions across commerce, POS, procurement, metrics and audit | Replace MySQL-specific query/driver behavior, not merely the connection string. |

## 4. Logical relationship map to formalize in PostgreSQL

The following are application-level relationships inferred from column names and call sites. They are **not yet certified foreign-key constraints**; each must be checked against all migrations and write paths before DDL.

- Identity/tenancy: `users` → `platformProfiles`; `users` → `workspaceMemberships`; `companies` → `stores`; `companies` ↔ `networkOrganizations`; `stores` ↔ memberships/roles.
- Catalogue: `commerceProducts` → `productSkus`; `productCategories` → child categories and SKUs; retailer/company assortment → SKU/product; `stores` + `productSkus` → `storeProductOffers`; supplier company + SKU/product → `supplierCatalog`.
- Multi-store cart: `users/customer` → `customerCarts` → `customerCartStores` → `customerCartLines`; each line must match the same store as its cart-store row and the selected offer/SKU.
- Multi-store checkout: `nativeCheckoutGroups` → `nativeStoreOrders` → `nativeStoreOrderLines`; each child order belongs to exactly one store and one parent checkout. Customer owns the parent and each child. Store operators may read only their own child order and lines.
- Retail operations: `stores` → `retailCustomers`, `posSessions`, `retailerInventoryBalances`, `storeProductOffers`; POS session → transactions → lines/refunds.
- Procurement: retailer company/store → `purchaseOrders` → `purchaseOrderLines`; supplier company → `supplierCatalog`; supplier payable and customer credit must not be merged into one balance.
- Finance: wallet account → wallet transactions; loyalty program → beneficiary balances → loyalty transactions; program → redemptions; customer Khata and supplier payable need distinct ledger semantics and access rules.
- Platform: user → notifications/alert counts/support tickets/analytics exports; audit logs reference actor and target entity; AI signals and forecasts reference business entities/SKUs/nodes.

## 5. High-priority design corrections before PostgreSQL schema creation

1. **Identity bridge:** use Supabase Auth UUID as the canonical authenticated identity. Define a controlled mapping from legacy numeric `users.id` to `auth.users.id`/profile UUID; do not cast IDs or use placeholder IDs.
2. **Tenant model:** formalize company, store, membership and role scopes. A retailer user may belong to a company and one or more stores; cashier/manager/owner permissions should be explicit.
3. **Multi-store privacy:** parent checkout is customer-visible; each retailer sees only its own store order, its lines and fulfilment data. Avoid exposing other stores' customer/order data through joins, views or RPCs. Validate cross-table store consistency.
4. **Foreign keys and constraints:** add real FK constraints, uniqueness, check constraints and indexes after validating historical data and all mutation flows. Avoid inventing constraints from names alone.
5. **Money and quantity:** preserve integer minor currency units with INR defaults where intended; check overflow, non-negative quantities, GST representation, decimal/weight-based SKU quantity needs and rounding rules.
6. **Ledger separation:** retain separate wallet, loyalty, customer Khata/receivables, supplier payables and payment-event records. Balances should reconcile to immutable transaction/ledger rows.
7. **Supplier Network vocabulary:** replace user-facing manufacturer role/workspace flows with supplier roles and supplier organization membership. Keep production/quality capabilities only if the agreed product scope requires them; no warehouse module is being introduced now.
8. **Shopify retirement:** remove Shopify runtime dependency and external ID assumptions after confirming no active data relies on them. Product master should use Lokli-owned identifiers; keep any historical external IDs only as nullable legacy metadata if needed.
9. **Group buying:** `retailOffers.offerType` contains `group_buying`, but a complete group-buying lifecycle (campaign, participants, threshold, expiry, settlement, cancellation/refund) is not established by this table alone. Design the required domain tables separately.
10. **RLS and grants:** every exposed `public` table needs RLS enabled and policies based on actual user/store/company scope. `TO authenticated` alone is not authorization. Views must not accidentally bypass RLS.
11. **Atomic operations:** checkout, inventory reservation, payment state changes, wallet/loyalty redemption and Khata repayment must use database transactions/constraints and idempotency protections.
12. **Legacy model conflicts:** review duplicate/overlapping models such as `commerceOrders` vs `nativeStoreOrders`, `loyaltyAccounts` vs program-based loyalty, and `inventorySignals` vs `retailerInventoryBalances` before deciding which are canonical.

## 6. Recommended PostgreSQL migration order

1. Identity and tenancy primitives: profiles mapping, companies, stores, memberships, role grants.
2. Product catalogue primitives: categories, product master, SKUs, assortment, store offers.
3. Supplier Network and procurement: supplier organization/catalogue, purchase orders/lines.
4. Inventory and POS: store inventory, sessions, transactions, lines, refunds.
5. Customer relationship and cart: retail customer links, cart, cart-store, cart-lines.
6. Checkout and orders: parent checkout, store orders, order lines, payment and delivery events.
7. Financial ledgers: Khata/customer receivables, supplier payables, wallet, payment records.
8. Loyalty and group buying: programs, balances, immutable transactions, redemptions, group campaigns.
9. Notifications, support, audit, analytics and AI/forecasting.
10. RLS, grants, policy tests, cross-tenant negative tests and migration verification.

Do not apply this as a single blind migration. Build small reviewed PostgreSQL migrations, verify each on the `lokli-dev` project, then convert the server DB layer and run tests. Keep Manus login active until the UUID bridge and all authorization paths are proven.

## 7. Explicit non-actions in this audit

- No PostgreSQL commerce tables were created.
- No Supabase data was deleted or migrated.
- No app login or database driver was switched.
- No Shopify/manufacturer code or tables were deleted.
- No production deployment or merge to the default branch occurred.

**Next implementation gate:** use this map to design the canonical PostgreSQL identity/tenancy + catalogue schema, then review its SQL and RLS policy matrix before applying any migration to `lokli-dev`.
