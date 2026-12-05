# Native Lokli Cart and Order — Safety Invariants

## Scope

This contract governs the replacement of Shopify cart and checkout with Lokli-native customer baskets and retailer-fulfilled orders. No Lokli warehouse is part of this flow.

## Cart ownership

- Every live cart belongs to one authenticated customer account and exactly one selected retailer store.
- The server derives customer identity from the authenticated session. A client-supplied customer ID is never authoritative.
- A cart identifier is a lookup key, not proof of ownership. Every read and mutation checks owner identity.
- One cart cannot contain products from multiple stores.
- A customer switching stores must explicitly start a new basket or confirm clearing the current basket.
- Anonymous browsing is allowed; anonymous persistent cart mutation is deferred until a secure signed guest-cart design is reviewed.

## Cart line rules

- Cart line references a Lokli SKU, not a Shopify variant/GID.
- Quantity must satisfy the SKU's unit/pack rules.
- Every add/update rechecks active store, published offer, current price and availability.
- Client totals, discounts, tax, stock and delivery fee are untrusted.
- A stale price or unavailable item produces a clear conflict response and requires customer confirmation; do not silently change the payable total.

## Checkout validation

Immediately before order creation, the server revalidates:
1. Customer account and selected store.
2. Store/company active status and delivery serviceability.
3. All SKU publication, price and stock records.
4. Quantity rules and minimum order.
5. Valid delivery address and contact information.
6. Server-calculated item totals, discounts, tax and delivery fee.

If any validation fails, no order or stock reservation is committed.

## Atomic order creation

One database transaction must:
- Lock or conditionally update all relevant store-SKU stock rows in a deterministic order.
- Verify available quantity for every line.
- Create one order header.
- Create immutable order-item snapshots containing SKU, title, pack/unit, quantity, unit price, tax rate/amount and line total.
- Create stock reservations for every line.
- Persist an idempotency key scoped to the customer and checkout operation.
- Mark the cart checked out only after all preceding writes succeed.

If any line fails, the transaction rolls back in full. Do not create a partial order unless the customer explicitly approves a split-order design.

## Order state machine

Allowed initial flow:
- `placed` → `accepted` → `preparing` → `ready_for_pickup` → `out_for_delivery` → `delivered`
- Retailer may reject before acceptance.
- Customer cancellation rules depend on order state and must be explicit.
- Every transition records actor, timestamp, previous state, new state and reason.
- Only the owning retailer store may accept/reject/prepare its orders.
- Customer can read only their own orders; delivery staff can access only assigned delivery jobs; admin access is audited.

## Stock reservation lifecycle

- Reservation is created atomically with order.
- Rejection, permitted cancellation or expiry releases the reservation exactly once.
- Successful fulfilment converts reserved quantity to sold quantity exactly once.
- Duplicate events must not double-reserve, release or deduct stock.
- Manual stock corrections use audited inventory movements, not direct balance edits.

## Payment boundary

- Order creation and payment capture are separate state transitions.
- Never mark an order paid because the browser says payment succeeded.
- Online payment requires a verified provider webhook, signature verification, provider event idempotency, refund/reversal support and reconciliation.
- COD can be a separate pending-collection method, not a fake paid event.
- Wallet balances and loyalty points are not interchangeable with order payment.
- No live payment activation is included in this migration phase.

## Operational controls

- Store all money as integer minor units (INR paise).
- Use server-side transaction and database uniqueness constraints; in-memory locks are insufficient.
- Rate-limit checkout and sensitive mutations.
- Log order and payment state changes without logging secrets or full payment credentials.
- Keep migrations additive and reviewed; never use blind schema push on production.

## Acceptance tests

- Customer A cannot read or mutate Customer B's cart.
- Customer cannot change cart store ID to access another store's offer.
- Duplicate checkout creates one order only.
- Two customers competing for the final unit cannot oversell.
- A failure on one line leaves no partial order or reservation.
- Cancellation releases stock exactly once.
- Retailer A cannot transition Retailer B's order.
- Client-supplied totals and payment status are ignored.
- Duplicate payment webhook cannot duplicate payment or loyalty events.
