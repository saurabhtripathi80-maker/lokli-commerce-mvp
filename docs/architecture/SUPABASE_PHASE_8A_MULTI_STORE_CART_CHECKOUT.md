# Lokli Phase 8A — Multi-Store Cart & Checkout Foundation

**Status:** Applied to the development Supabase project `lokli-dev` only.  
**Project ref:** `bfjbotflpnpaxqdobjwv`  
**Environment:** Development / Free tier.  
**No production data or legacy MySQL tables were changed.**

## Product rule

A customer has one active Lokli cart that may contain products from multiple stores. Each cart line explicitly carries its own `store_id`, `offer_id`, and `sku_id`. Checkout is modelled as one customer-owned parent checkout group containing one independent child order per store.

A retailer/store must never receive the parent checkout or another store's order lines. A customer can see the parent checkout and all child orders belonging to that customer.

## Tables added

| Table | Purpose |
|---|---|
| `customer_addresses` | Customer-owned saved delivery addresses. |
| `carts` | One active cart per customer. |
| `cart_items` | Multi-store cart lines, with store and offer identity retained. |
| `checkout_groups` | Customer-only parent checkout across stores. |
| `store_orders` | One child order per store, with its own totals and delivery-address snapshot. |
| `store_order_items` | Store-specific immutable-at-order-time product/price/tax snapshots. |

Money is stored as integer paise (INR). Quantities support fractional values. Store order rows retain both `store_id` and `organization_id`; a composite foreign key ensures that the store belongs to that organization.

## Security and integrity

- RLS is enabled on all six new tables.
- Customer addresses, carts and cart lines are restricted to the authenticated customer who owns them.
- A partial unique index prevents more than one active cart per customer.
- Cart lines are unique per cart + store + SKU, so the same SKU can be present from two different stores without merging the stores' fulfilment.
- A database trigger validates that a cart line's offer, store and SKU match, and that the offer, store, retailer organization, SKU and product are currently active/published/available.
- The cart validation trigger uses a private, trigger-only SECURITY DEFINER function because customer sessions intentionally cannot read private retailer/store records. The function has an empty search_path, fully-qualified table names, verifies `auth.uid()` owns the active cart, and has direct EXECUTE revoked from public/anon/authenticated.
- The timestamp trigger function is SECURITY INVOKER with an empty search_path.
- Parent checkout rows are readable only by their customer. Store orders are readable by their customer and authorized store staff; organization owner/admin can oversee the organization's stores. Store staff cannot read the parent checkout group.
- Store order items inherit access through their matching parent store order and the same store ID.
- No authenticated direct INSERT/UPDATE/DELETE grant is given on checkout/order tables. Order creation and status transitions must be implemented through a trusted transactional path in the next phase.
- Explicit authenticated grants were added for customer address/cart operations. Anonymous access is revoked from all six tables.
- Supporting foreign-key indexes were added, including a missing catalogue SKU index identified by the advisor.

## Database migrations applied

1. `20261205184532_lokli_multi_store_cart_checkout_foundation`
2. `20261205184552_lokli_cart_validation_and_fk_index_hardening`

## Verification

- All six tables exist and RLS is enabled.
- Policies: 4 on customer_addresses, 4 on carts, 4 on cart_items, 1 on checkout_groups, 1 on store_orders, 1 on store_order_items.
- Cart validation trigger function metadata confirms SECURITY DEFINER with `search_path=''`; timestamp function confirms SECURITY INVOKER with `search_path=''`.
- All six new tables contain zero rows; no fake customer/store/order data was inserted.
- Supabase issue checks returned no warning-or-higher findings; security, performance and health checks completed.
- Informational unused-index notices are expected while the development tables are empty.

## Deliberate next work (not yet implemented)

Phase 8B must implement the trusted, atomic checkout operation:
1. Re-read and lock the customer's active cart.
2. Revalidate each offer and current store price; never trust a price sent by the browser.
3. Validate delivery address and store eligibility.
4. Group cart lines by store and create one checkout group plus one child store order per store in a single transaction.
5. Copy only the required delivery address and product/price/tax snapshots into each store order.
6. Mark the cart converted only after every child order is created successfully.
7. Add safe order status transition rules and idempotency protection.
8. Add authenticated integration tests for customer-vs-store isolation before connecting the app UI.

Inventory reservation, payment provider integration, refunds and delivery assignment are intentionally separate follow-up work. The application still uses the legacy Manus/MySQL runtime; these new tables are not yet wired into the app.
