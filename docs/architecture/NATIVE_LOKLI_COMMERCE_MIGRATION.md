# Native Lokli Commerce — Shopify Exit Plan

## Decision

Lokli customer commerce will be first-party and store-centric. Shopify is not the commerce system of record and must not remain a runtime dependency after the migration is complete. No Lokli warehouse is introduced. Orders are fulfilled by the selected retailer store.

## Current verified coupling (feature/lokli-foundation-scope)

- `server/routers/commerce.ts` delegates catalogue, collections, and all cart operations to `server/_core/shopify.ts`.
- All commerce cart procedures are currently public and accept a browser-supplied cart ID. This is not an acceptable ownership model for live customer carts.
- `client/src/contexts/CartContext.tsx` persists the Shopify cart ID in localStorage and opens the Shopify checkout URL.
- `client/src/pages/Shop.tsx` and `ProductDetail.tsx` use Shopify-shaped product/variant types and include preview records with Shopify GIDs.
- `shared/commerce/types.ts` describes a normalized Shopify-style variant/cart contract.
- `drizzle/schema.ts` has Shopify-specific columns: `commerceProducts.shopifyProductId`, `commerceOrders.shopifyOrderId`, and `networkOrganizations.shopifyLocationId`. These must be retired additively and only after data/dependency review.
- `commerceOrders` is currently a single-product order shape. It cannot represent a real multi-line Lokli basket without a proper order-items model.
- Existing native building blocks include `stores`, `productSkus`, `retailerAssortments`, `retailerInventoryBalances`, `retailCustomers`, authenticated `platformProfiles`, and audit logs.

## Target ownership and data flow

1. Product identity is a Lokli-owned stable SKU/product handle; Shopify IDs are never required.
2. A published retailer assortment determines which products a store offers.
3. Store-specific selling price and stock determine the offer shown to a customer. Never show a global product price as if it were a store's price.
4. A cart belongs to an authenticated customer and one selected store. Server-side identity determines the customer; the browser never chooses another user's cart ID.
5. Checkout revalidates store status, product availability, current price, delivery serviceability, minimum order and stock. Client-submitted totals are never trusted.
6. Order creation stores immutable item snapshots (SKU, title, pack, quantity, unit price, tax and line total), reserves stock transactionally, and records an idempotency key.
7. Retailer acceptance, cancellation, expiry and fulfilment update order state and stock reservation through audited server-side transitions.
8. Payment is a separate integration phase. Until a verified payment provider and webhook/idempotency/reconciliation process exist, support only an explicitly configured COD/test checkout; do not create fake paid events or a real-money wallet.

## Migration sequence

### Phase A — native catalogue (read-only first)
- Add Lokli-owned product fields and store offer/pricing model without deleting legacy Shopify columns.
- Implement public reads only for active stores, published SKUs, active assortment and valid stock/price.
- Add retailer-scoped management for store offers; derive store/company from authenticated membership.
- Replace demo/global marketplace cards with actual store/product offers. No fabricated nearby stores or availability.
- Tests: cross-store isolation, unpublished SKU exclusion, no-price/no-stock behaviour, stale/closed store exclusion.

### Phase B — native cart (no checkout yet)
- Add cart and cart-line tables with customer ownership and selected store.
- Require authenticated customer identity; do not accept a raw cart ID as authorization.
- Enforce one store per cart. Changing store must explicitly clear or migrate the basket with customer confirmation.
- Revalidate SKU, price and stock on every mutation.
- Tests: unauthenticated access denied, cross-customer access denied, cross-store line rejected, stale price/stock handled.

### Phase C — native order and retailer workflow
- Add order headers, order item snapshots, order status history, stock reservations and idempotency records.
- Create order + reservations in one DB transaction with concurrency-safe stock checks.
- Add retailer accept/reject/partial-availability workflow and customer order tracking.
- Keep COD/test payment separate from verified online payment.
- Tests: duplicate checkout, concurrent last-unit checkout, cancellation/release, retailer ownership, amount snapshot correctness.

### Phase D — remove Shopify
Only after A-C are deployed and validated:
- Switch `/shop`, product detail, customer home, cart and order status to native APIs.
- Remove Shopify adapter, normalizer, GraphQL types, environment variables, probe script and package/config references if unused.
- Remove Shopify-specific schema columns through a reviewed follow-up migration only after confirming no required historical mapping.
- Remove Shopify-specific UI preview IDs and all Shopify checkout handoffs.
- Run repository-wide search, typecheck, unit/integration tests and production build. Verify no Shopify runtime calls remain.

## Explicit exclusions and safety gates

- No Shopify data or account is deleted by this plan.
- No production database migration, deployment, payment provider setup, or live order activation is authorized by this document.
- Do not run `db:push` as a shortcut. Use reviewed, versioned, additive migrations first.
- Do not activate online payment or wallet balance mutation until verified provider events, refund/reversal handling, ledger reconciliation, and an appropriate India compliance review are complete.
- Do not introduce a Lokli warehouse. The retailer store is the fulfilment source.
- Do not merge to `main` until the native flow passes validation and the owner approves.

## Completion definition

Shopify exit is complete only when all customer-facing catalogue/cart/checkout/order flows use Lokli APIs, no runtime environment secret or network request is needed for Shopify, no Shopify GID is present in active product/cart UI data, all customer carts and orders are server-owned and store-scoped, and automated tests prove the isolation and transaction rules above.
