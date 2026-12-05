# Lokli Supabase Phase 7A — PostgreSQL Catalogue Foundation

**Status:** Applied and verified in development Supabase project `lokli-dev`  
**Project ref:** `bfjbotflpnpaxqdobjwv`  
**Repository branch:** `feature/supabase-auth-foundation`

## What was added

This phase creates the first native PostgreSQL commerce domain alongside the existing organization/store foundation. It is additive: it does not alter or delete legacy MySQL source definitions, existing auth, or existing application runtime.

Tables created:

1. `product_categories` — hierarchical product categories.
2. `products` — Lokli-owned canonical product master; no Shopify product ID.
3. `product_skus` — barcode/pack/unit/GST/MRP reference data.
4. `retailer_assortments` — optional retailer-organization-level SKU selection.
5. `store_product_offers` — each store's own customer-facing price and publication state.

All IDs are UUIDs. Timestamps use `timestamptz`. Monetary values use integer paise (`bigint`). Fractional pack quantities use `numeric(12,3)`.

## Security and access model

- RLS is enabled on all five tables.
- Active categories, products and SKUs are readable through the Data API by anonymous and authenticated marketplace visitors. Canonical catalogue writes are reserved for trusted server-side workflows using the server-only service role.
- Retailer assortment rows are visible only to active members of the owning organization. Owner/admin/manager roles can manage them.
- A store's published, available offer is marketplace-visible only when its store and retailer organization are active.
- Draft and paused offers remain visible only to authorized members of that store (or its organization owner/admin).
- Store owner/admin/manager/stock-manager roles can create and update offers; store owner/admin/manager can delete them. Organization owner/admin can administer offers across their organization.
- Customer-facing offers expose the published selling price, not retailer purchase cost, inventory balance, or another store's private operations.

## Verification

Applied Supabase migrations:

- `20261205173422 lokli_catalogue_foundation`
- `202612051734xx lokli_catalogue_select_policy_consolidation` (the exact version is recorded in Supabase migration history)

After the first application, the advisor identified duplicate permissive SELECT policies for authenticated users on `store_product_offers`. The policies were consolidated into one authenticated policy plus a separate anonymous marketplace policy.

Final Supabase issue checks returned no warning findings; security, performance and health checks were complete. All five tables report RLS enabled. The new tables currently contain zero rows; no test or sample business data was inserted.

## Deliberate boundaries

- No product/category seed data has been inserted yet.
- No UI or tRPC/API integration has been changed.
- The current app runtime is still Manus-session + MySQL/Drizzle. Do not point it at these tables until the PostgreSQL runtime adapter and identity mapping are ready.
- Legacy MySQL tables `commerceProducts`, `productSkus`, `retailerAssortments` and `storeProductOffers` remain in source code for compatibility review; this phase does not migrate their data.
- Supplier catalogue, inventory quantities, stock movements, purchase orders, cart, checkout and order tables are later phases.
- `updated_at` is currently application-managed on update; add a shared timestamp trigger or ensure every write path sets it before app integration.
- Category-cycle prevention belongs in trusted category write workflows; the self-reference FK alone does not prevent cycles.

## Next implementation gate

Phase 7B should define the trusted catalogue administration/write path and its test fixtures, then connect the retailer product/offer screens through a server-side adapter. Before any app cutover, test negative access cases: a customer cannot read draft offers; a store member cannot read another store's draft offers; one retailer organization cannot edit another retailer's assortment or offers.
