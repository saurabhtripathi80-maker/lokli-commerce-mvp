# Native Lokli Catalogue — Data and API Contract

## Purpose

Replace the Shopify-backed storefront catalogue with a Lokli-owned catalogue. The customer must see a product only when an active retailer store has deliberately published it and has a valid store-specific selling price and stock record.

## Existing schema to reuse

- `productSkus`: stable Lokli SKU identity, SKU code, pack size, MRP, purchase/selling/wholesale price, barcode, GST rate and lifecycle.
- `productCategories`: category tree.
- `retailerAssortments`: retailer-company selection and publication status.
- `retailerInventoryBalances`: store-level available quantity.
- `stores` and `companies`: store/company status and location.
- `platformProfiles`: authenticated retailer store/company scope.

Do not create another global product master or duplicate existing SKU identity. Audit the missing product title, description and image ownership before implementing the customer projection; the current `productSkus` table does not itself provide all display metadata.

## Required data rule

A customer-facing offer is eligible only when all are true:

1. Store belongs to an active retailer company and store status is active.
2. SKU lifecycle is active.
3. SKU is selected for the retailer company and assortment status is active.
4. Store has a stock balance for that SKU with available quantity greater than zero.
5. A valid store-specific selling price exists.
6. Product metadata is complete enough to display without inventing brand, pack, image or claims.

The displayed price must be the store's price, not a global catalogue price. If store-level pricing is not represented independently today, add a dedicated store-SKU offer table rather than silently using the global `productSkus.sellingPriceMinor` as every retailer's price.

## Proposed read API

- `marketplace.stores.nearby`: only active stores with serviceable location data; location input is a search hint, never an authorization credential.
- `marketplace.storeCatalog`: requires store ID and pagination; returns only eligible offers for that store.
- `marketplace.productOffer`: returns one SKU offer for one store, including price, pack, stock state and availability timestamp.

Public responses must not expose purchase price, supplier cost, credit limits, internal company notes, customer data, or exact inventory quantities. Return an availability label or coarse stock state where appropriate.

## Proposed retailer write API

- `retailer.catalogue.list`: authenticated retailer scope derived from session.
- `retailer.catalogue.publish`: retailer can publish only SKUs in its authorized assortment.
- `retailer.catalogue.updateOffer`: retailer can change only its own store's selling price, offer status and customer-facing availability.
- `retailer.catalogue.unpublish`: soft-unpublish; preserve order history and SKU identity.

Never accept companyId/storeId as proof of authority. Derive ownership from the authenticated membership and verify SKU and store relationships server-side.

## Pricing and quantity representation

- Monetary values remain integer minor units (paise for INR).
- Pack-based quantity and loose-weight quantity must not be conflated. Introduce a unit model before enabling weight-based online ordering.
- Avoid floating-point arithmetic for price calculations.
- A product with unknown price or stock must not be advertised as purchasable.

## Customer experience requirements

- Select a store before adding store-specific products to cart.
- Clearly show store name, pack size, price and availability.
- Do not show a fabricated ETA or "nearby" claim without distance/operating data.
- If a store closes or stock changes, explain the issue and refresh the offer before checkout.
- No Shopify GIDs or Shopify checkout URL in customer-facing data.

## Acceptance tests

- Inactive store, company, SKU or assortment is excluded.
- SKU from another retailer's assortment is not leaked.
- Store A's price/stock is never returned for Store B.
- Missing price or missing inventory is not treated as available.
- Retailer A cannot publish or edit Retailer B's offer.
- Public output contains no internal purchase cost or supplier fields.
- Pagination is bounded and stable.
