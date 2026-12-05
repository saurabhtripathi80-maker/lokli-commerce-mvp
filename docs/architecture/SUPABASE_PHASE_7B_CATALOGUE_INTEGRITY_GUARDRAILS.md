# Lokli Supabase Phase 7B — Catalogue Integrity Guardrails

**Status:** Applied and verified in development Supabase project `lokli-dev`  
**Project ref:** `bfjbotflpnpaxqdobjwv`  
**Branch:** `feature/supabase-auth-foundation`

## Migration

- `20261205173806 lokli_catalogue_integrity_guardrails`

This migration is additive. It does not alter Manus OAuth, the MySQL/Drizzle runtime, legacy tables, or existing business data.

## Guardrails added

### 1. Automatic update timestamps
A private, SECURITY INVOKER trigger function maintains `updated_at` on:
- `product_categories`
- `products`
- `product_skus`
- `retailer_assortments`
- `store_product_offers`

The app no longer needs to remember to set the timestamp for these five catalogue tables.

### 2. Category hierarchy cycle prevention
A private SECURITY INVOKER trigger rejects:
- a category becoming its own parent;
- an existing category being moved under one of its descendants.

The self-referencing foreign key still handles missing parents; the trigger handles cycles.

### 3. Retailer assortment validation
Before an assortment row is inserted or its organization/SKU/status is changed, the database checks:
- the organization is a retailer organization;
- the SKU exists and is active;
- its parent product is active.

### 4. Store offer validation
Before an offer is inserted or its store/SKU/status changes, the database checks:
- the store belongs to an active retailer organization type (for publishing);
- the SKU is present in that retailer organization's assortment;
- a published offer requires the assortment item to be active;
- a published offer requires the store and organization to be active.

This prevents a retailer from publishing a SKU that was never selected in its own assortment.

### 5. Barcode uniqueness
A partial unique index now prevents duplicate non-NULL barcode values across SKUs while allowing products without a barcode.

## Security posture

- All new trigger functions use SECURITY INVOKER and an empty search_path.
- No new public RPC endpoint was created.
- Direct EXECUTE privileges on the private trigger functions are revoked from anon/authenticated/public.
- RLS remains enabled on all catalogue tables.
- Existing role and row-level policies remain in force.

## Verification

- Migration recorded as `20261205173806`.
- Category-cycle negative test passed: attempted parent/descendant cycle was rejected.
- Test categories were removed; verification returned zero leftover test rows.
- Supabase security, performance and health issue checks returned no warnings.
- Trigger metadata confirmed all intended triggers exist.
- Trigger functions confirmed SECURITY INVOKER and no direct anon/authenticated EXECUTE privilege.

## Remaining test gate

The assortment/offer trigger branches still need authenticated integration tests using real test users and memberships. No fake auth users, organizations, stores, products, SKUs, assortments or offers were created during this phase.

## What is not done yet

- No trusted server-side catalogue administration API has been connected.
- No retailer UI/tRPC integration has been changed.
- No seed products/categories have been inserted.
- The application still uses Manus sessions and the legacy MySQL/Drizzle runtime.
- Do not expose a service-role key in the browser or switch the app database driver at this stage.

## Next phase

Phase 7C should implement the server-side catalogue adapter and authenticated integration tests, but only after resolving the staged Manus-to-Supabase identity bridge. The adapter must derive organization/store access from verified memberships, never from caller-supplied organization/store IDs alone.
