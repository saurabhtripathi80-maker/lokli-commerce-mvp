# Lokli Phase 8B — Atomic Multi-Store Checkout

## Status
- Applied to the `lokli-dev` Supabase development project.
- Migration committed on `feature/supabase-auth-foundation`.
- Database function metadata verified.
- Authenticated end-to-end checkout test remains pending because the project has no test Auth users, stores, catalogue offers, or cart data yet.

## Customer flow
1. Customer has one active cart that may contain products from several stores.
2. Customer selects a saved delivery address and optionally adds one note.
3. `public.place_lokli_checkout(address_id, note)` derives the customer from `auth.uid()`; it does not accept a customer ID or client-supplied totals.
4. The function locks the active cart and its lines, revalidates every offer, SKU, product, store, retailer organization, and retailer assortment, and aborts the entire transaction if any line is no longer valid.
5. One customer-visible checkout group is created.
6. One independent child order is created per store, with only that store's line snapshots.
7. Cart status changes to `converted` only after every child order and line has been created.
8. The RPC returns the checkout number, total, and per-store order references.

## Pricing and payment rules
- Selling price is read from each store's current published offer at checkout; browser totals are never trusted.
- GST is extracted from the customer-facing selling price as an inclusive amount using the SKU GST rate.
- INR values remain integer paise; quantities retain fractional precision.
- Discounts and delivery fees are currently zero because no approved pricing/fee policy or store delivery-fee configuration exists in this schema.
- Payment status remains `pending`; this RPC does not collect money or claim payment success.

## Security
- The function derives identity from `auth.uid()`, checks that the saved address belongs to the caller, and locks the caller's active cart.
- Function has a fixed empty `search_path`.
- Execute is revoked from `PUBLIC` and `anon`; granted only to `authenticated`.
- SECURITY DEFINER is intentional because authenticated users have no direct write grants on checkout/order tables. The function validates ownership and all commercial records before writing.
- Supabase's linter reports the expected warning that an authenticated role can execute this SECURITY DEFINER RPC. This is an intentional, narrowly granted transactional endpoint, not a general-purpose privileged function.

## Not yet delivered
- No inventory reservation or stock decrement; inventory module is a later phase.
- No delivery-fee calculation or payment gateway capture.
- No UI/tRPC integration yet; Supabase Auth is still not wired into the existing Manus session runtime.
- No authenticated multi-store integration test yet; do not label checkout as end-to-end complete until this passes.
