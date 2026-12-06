# Supabase PostgreSQL Cutover — Phase 2 Inventory

Branch: `feature/supabase-auth-foundation`

## Executive finding

The application is **not yet using Supabase as its operational database**. The current runtime data layer remains MySQL-specific. Supabase project `lokli-dev` currently contains only `public.profiles` (RLS enabled, zero rows at audit time). The Supabase Auth profile trigger and profile self-access policies are Phase 1 foundation only; they do not mean application authentication or commerce data has been cut over.

## Confirmed MySQL coupling

- `drizzle.config.ts`: Drizzle Kit dialect is `mysql`; schema points to `drizzle/schema.ts`; credentials use `DATABASE_URL`.
- `drizzle/schema.ts`: imports `mysql-core` and declares **55 MySQL tables**.
- `server/db.ts`: imports `drizzle-orm/mysql2`; uses MySQL result metadata (`affectedRows`) and has **44 exported database functions** at audit time.
- `package.json`: includes `mysql2`; `db:push` runs Drizzle generate + migrate and must not be used against Supabase.
- `server/_core/sdk.ts` and `server/_core/context.ts`: request authentication still verifies Manus OAuth session cookies and resolves users by Manus `openId`; the app's user shape uses numeric IDs.
- Existing SQL history is in `drizzle/0000...0027...`; latest migrations 0024–0027 add customer account linking, store offers, multi-store cart, and multi-store checkout/orders. These are MySQL DDL, not executable Supabase migrations.

## Existing table inventory (55)

### Identity and tenancy
`users`, `platformProfiles`, `workspaceMemberships`, `companies`, `stores`, `networkOrganizations`

### Catalog and supply
`commerceProducts`, `productCategories`, `productSkus`, `retailerAssortments`, `storeProductOffers`, `inventorySignals`, `supplierCatalog`, `productionBatches`, `qualityLabTests`

### Customer cart and orders
`customerCarts`, `customerCartStores`, `customerCartLines`, `nativeCheckoutGroups`, `nativeStoreOrders`, `nativeStoreOrderLines`, `commerceOrders`, `paymentEvents`, `deliveryEvents`, `demandEvents`

### Retail operations, procurement and finance
`retailCustomers`, `purchaseOrders`, `purchaseOrderLines`, `retailOffers`, `ledgerEntries`, `posSessions`, `posTransactions`, `posTransactionLines`, `retailerInventoryBalances`, `posRefunds`, `walletAccounts`, `walletTransactions`

### Loyalty, platform and analytics
`loyaltyAccounts`, `loyaltyPrograms`, `loyaltyBalances`, `loyaltyTransactions`, `loyaltyPartnerRules`, `loyaltyRedemptionItems`, `loyaltyRedemptions`, `creditFacilityRequests`, `platformNotifications`, `platformAlertCounts`, `supportTickets`, `auditLogs`, `aiSignalOutcomes`, `analyticsSnapshots`, `analyticsExports`, `operationsNodes`, `smartDispatches`, `aiForecasts`

## Cutover blockers / design risks

1. **Identity mismatch:** current app users use auto-increment integer IDs and Manus `openId`; Supabase Auth uses UUID `auth.users.id`. Every user-owned FK and lookup must be migrated to a stable UUID mapping. Never map all users to a dummy integer or trust a client-supplied role.
2. **Authorization is not tenant-safe yet:** current schema has many owner/store/company identifiers but little or no declared FK enforcement in the Drizzle schema. RLS policies must be derived from verified membership and ownership relationships, not merely copied as `auth.uid() = user_id`.
3. **Multi-store cart privacy:** cart owner, cart-store membership, line-to-store, offer-to-store, checkout group and child orders must be constrained together. A customer may have one cart containing products from multiple stores; one store must never read another store's private customer/order data.
4. **Ledger separation:** Khata/customer credit, supplier payable, wallet balance, payment events and loyalty points are separate financial domains. Preserve immutable transaction history and avoid collapsing balances into a generic wallet.
5. **MySQL-specific schema/runtime:** `mysqlEnum`, `mysqlTable`, `AUTO_INCREMENT`, `ON UPDATE CURRENT_TIMESTAMP`, MySQL driver/result metadata, and SQL dialect assumptions require explicit PostgreSQL equivalents.
6. **Migration history is not a ready PostgreSQL schema:** the existing `drizzle/*.sql` files are MySQL DDL. Do not replay them on Supabase.
7. **No data migration has been authorized or verified:** Supabase public schema contained only the Phase 1 profile table at audit time. Do not claim commerce data is present in Supabase.

## Safe implementation sequence

1. Finish a query-by-query audit of all 44 database functions and their router call sites, plus all auth/session paths and MySQL-specific SQL.
2. Produce a PostgreSQL schema/migration design with explicit PKs, FKs, unique constraints, indexes, enums/check constraints, timestamps and UUID identity mapping. Preserve the 55-table feature model unless a documented product decision approves a change.
3. Apply additive PostgreSQL migrations to the development Supabase project only. Do not drop or rename existing objects. Keep RLS disabled only for internal migration staging if absolutely necessary; enable and test it before any app exposure.
4. Convert the server data layer and Drizzle config/driver to PostgreSQL in a feature branch. Keep the existing UI/API contracts stable.
5. Integrate Supabase Auth JWT verification and map `auth.users.id` to application profiles/memberships. Only then retire Manus OAuth runtime paths.
6. Add automated tests for cross-customer, cross-store, cross-retailer and cross-role access, including cart/order/ledger privacy. Run type-check, tests and production build.
7. If any real legacy data exists, export/backup, map IDs, import transactionally, reconcile row counts and money totals, and keep a rollback plan before switching runtime traffic.

## Explicit safety rails

- Never run `pnpm db:push` or Drizzle MySQL migrations against Supabase.
- Never point `mysql2` at a Supabase PostgreSQL connection string.
- Do not remove Manus OAuth until Supabase JWT auth and all protected routes are tested.
- Do not expose service-role credentials to browser code.
- Do not enable broad authenticated table access as a shortcut around RLS.
- No production deployment or paid-plan change is part of this phase.

## Audit status

- [x] Confirm current Git branch and Phase 1 files.
- [x] Inspect package, Drizzle config, schema, database module, auth SDK and context.
- [x] Inspect latest MySQL migrations 0024–0027, including multi-store cart and checkout/order schema.
- [x] Inspect Supabase public schema inventory.
- [ ] Complete database function-to-router call-site matrix.
- [ ] Design and review PostgreSQL DDL for all 55 tables.
- [ ] Implement PostgreSQL data layer and auth cutover.
- [ ] RLS and isolation tests; full CI.
