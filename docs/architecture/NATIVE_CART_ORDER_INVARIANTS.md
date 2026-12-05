# Native Lokli Multi-Store Cart and Order — Safety Invariants

## Scope
This contract governs the replacement of Shopify cart and checkout with Lokli-native multi-store customer carts and retailer-fulfilled orders. No Lokli warehouse is part of this flow.

## Multi-store cart model
- A customer has one logical cart that may contain products from multiple selected stores.
- The logical cart is owned by exactly one authenticated customer account.
- Each store in that cart has a separate store basket/partition. Every basket belongs to exactly one store and contains only that store's SKUs.
- Cart lines are scoped through their store basket; a line cannot be moved across stores by changing a client-supplied store ID.
- The server derives customer identity from the authenticated session. A client-supplied customer ID is never authoritative.
- A cart or basket identifier is a lookup key, not proof of ownership. Every read and mutation checks owner identity.
- A customer may add products from Store A and Store B in the same logical cart. The customer sees a combined cart summary, with a separate subtotal, item list, availability and delivery/fulfilment details for each store.
- A store can never read another store's basket, lines, customer cart activity, price-management data, inventory, or orders. Retailers do not get access to an unplaced customer cart. After checkout, each retailer sees only its own resulting order and the customer/order fields needed to fulfil it.
- Customer-facing cart reads are limited to the authenticated customer's own logical cart and its store partitions.
- Anonymous browsing is allowed; anonymous persistent cart mutation is deferred until a secure signed guest-cart design is reviewed.

## Store-specific catalogue and price rules
- Cart lines reference a Lokli SKU and a store-specific published offer, not a Shopify variant/GID or a global product price.
- The authoritative selling price is the selected store's active published offer. The same SKU may have different prices in different stores.
- A store may manage only offers and stock belonging to its authenticated store/company scope.
- Public marketplace responses expose only customer-safe fields; never expose purchase price, supplier cost, exact stock count, another store's private data, or customer information.
- Quantity must satisfy the SKU's unit/pack rules. Weighted/loose goods require an explicit unit and precision model before they can be enabled.
- Every add/update rechecks active store, published offer, current store price and availability.
- Client totals, discounts, tax, stock, delivery fee and store ownership are untrusted.
- A stale price or unavailable item produces a clear conflict response and requires customer confirmation; do not silently change the payable total.

## Multi-store checkout and order split
- Checkout validates every store basket independently, then presents the customer with a combined payable summary.
- The server creates one separate retailer order per store basket, all linked to one customer checkout/group reference. Each order has its own store, order number, item snapshots, subtotal, tax, delivery fee, fulfilment state and payment allocation.
- A retailer receives only its own store order. No retailer can query the parent cart, sibling store baskets, sibling store orders, or another store's pricing/inventory/customer activity.
- If one store basket fails validation, do not silently drop it or partially place orders. Show the affected store and reason, recalculate the combined total, and require customer confirmation before proceeding.
- Delivery fee, minimum order, serviceability and estimated fulfilment are evaluated per store; the combined summary must not imply a single store fulfils all items.
- A checkout idempotency key is scoped to the customer checkout operation and prevents duplicate creation of any child store orders.

Immediately before order creation, the server revalidates:
1. Authenticated customer identity and ownership of the logical cart.
2. Each selected store/company's active status and serviceability for the delivery address.
3. Every store-specific published offer, active SKU, current store price and stock record.
4. Quantity/unit rules and each store's minimum order.
5. Valid delivery address and contact information for each store's fulfilment.
6. Server-calculated item totals, discounts, tax and per-store delivery fees.

If any validation fails, no order or stock reservation is committed until the customer confirms the revised cart.

## Atomic order creation
- Use a database transaction for each checkout operation; lock or conditionally update all relevant store-SKU stock rows in deterministic order.
- Verify available quantity for every line across every store before committing any order.
- Create one order header per store basket, with a shared checkout/group reference.
- Create immutable order-item snapshots containing store, SKU, title, pack/unit, quantity, unit price, tax rate/amount and line total.
- Create stock reservations for every line.
- Persist checkout idempotency and child-order uniqueness.
- Mark all included store baskets checked out only after every child order and reservation succeeds.
- If any line/store fails, roll back the whole checkout operation. Do not create a partial multi-store checkout unless the customer explicitly approves the reduced set of stores.

## Order state machine and retailer isolation
- Allowed initial flow: `placed` → `accepted` → `preparing` → `ready_for_pickup` → `out_for_delivery` → `delivered`.
- Retailer may reject its own order before acceptance.
- Customer cancellation rules depend on order state and must be explicit.
- Every transition records actor, timestamp, previous state, new state and reason.
- Only the owning retailer store may read or transition its orders.
- Customer can read only their own store orders; delivery staff can access only assigned delivery jobs; admin access is audited.
- A store's API scope must be derived from the authenticated retailer membership on the server. Never accept retailerCompanyId/storeId as authority from the browser.

## Stock reservation lifecycle
- Reservation is created atomically with its store order.
- Rejection, permitted cancellation or expiry releases the reservation exactly once.
- Successful fulfilment converts reserved quantity to sold quantity exactly once.
- Duplicate events must not double-reserve, release or deduct stock.
- Manual stock corrections use audited inventory movements, not direct balance edits.

## Payment boundary
- Order creation and payment capture are separate state transitions.
- Never mark an order paid because the browser says payment succeeded.
- Online payment requires a verified provider webhook, signature verification, provider event idempotency, refund/reversal support and reconciliation.
- Payment allocation must reconcile the combined checkout total to its individual store orders; do not treat a retailer's order amount as another store's payment.
- COD can be a separate pending-collection method, not a fake paid event. Collection/settlement must be attributable to the correct store order.
- Wallet balances and loyalty points are not interchangeable with order payment. Multi-store wallet allocation needs a separate ledger and settlement design.
- No live payment activation is included in this migration phase.

## Operational controls
- Store all money as integer minor units (INR paise).
- Use server-side transactions and database uniqueness constraints; in-memory locks are insufficient.
- Rate-limit checkout and sensitive mutations.
- Log order and payment state changes without logging secrets or full payment credentials.
- Keep migrations additive and reviewed; never use blind schema push on production.

## Acceptance tests
- Customer A cannot read or mutate Customer B's logical cart or any store basket.
- Customer can hold products from multiple stores in one logical cart.
- A store basket cannot contain another store's products.
- Changing a client-supplied storeId/basketId cannot expose another store's offer, stock, cart or order.
- Retailer A cannot read Retailer B's basket, customer cart activity, offers, inventory or order.
- Same SKU can show different valid prices in different stores; each line uses its own store offer.
- A price/stock change is detected before checkout and requires confirmation.
- Duplicate checkout creates one set of store orders only.
- Two customers competing for the final unit cannot oversell.
- A failure in any store basket leaves no partial order or reservation.
- Cancellation/rejection releases the correct store's stock exactly once.
- Retailer can transition only its own store order.
- Client-supplied totals, store IDs and payment status are ignored as authority.
- Duplicate payment webhook cannot duplicate payment or loyalty events.


## Current native checkout implementation boundary (December 2026)
- The additive order schema introduces a customer-owned checkout group, one child order per store, and immutable product/price snapshots.
- The checkout group idempotency key is unique per customer; each checkout group can have at most one child order per store.
- Child order records carry only that store's scope and customer fulfilment details. Retailer reads must filter by the authenticated store membership and must never expose sibling child orders.
- Initial order payment state is always `pending`; this schema does not authorise payment capture or mark COD as paid.
- This schema alone does not establish delivery serviceability, delivery fee, minimum-order rules, or atomic stock reservation. The order-placement API must remain disabled until those checks and transaction/rollback tests are implemented.
- Address and phone are snapshots supplied during checkout; future saved-address support must be customer-owned and independently verified.
