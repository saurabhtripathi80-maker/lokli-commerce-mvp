# LOKLI Admin Platform Architecture

## Control boundaries

The Admin Control Tower is an operational read model over shared commerce entities. It does not duplicate product, order, inventory, payment, or delivery records. `users` and `platformProfiles` establish identity and role; `companies`, `stores`, and `workspaceMemberships` establish business ownership; `commerceProducts`, `productSkus`, and `productCategories` establish canonical catalog identity; `retailerInventoryBalances` and `inventorySignals` establish stock; `commerceOrders`, `posTransactions`, and `posTransactionLines` establish demand and sales; `paymentEvents`, `ledgerEntries`, and `purchaseOrders` establish money movement; `deliveryEvents` and `smartDispatches` establish fulfilment; `retailOffers` establishes promotions; `platformNotifications` establishes role-scoped alerts; `supportTickets` establishes issue resolution; and `analyticsSnapshots`/`analyticsExports` establish time-bounded reporting.

## Explicit role policy

| Role | Allowed operating scope | Restricted actions |
|---|---|---|
| Super admin | All platform administration, policy, permissions, audit, recovery | None without audit trail |
| Operations admin | Orders, delivery, partner onboarding, exceptions, SLA | Settlement configuration and owner-account changes |
| Finance admin | Payments, refunds, settlements, credit approvals | Catalog lifecycle and role administration |
| Catalog admin | Canonical products, variants, categories, supplier terms, brands | Payouts, refunds, and identity administration |
| Support admin | Tickets, customer communication, assignment, SLA resolution | Money movement and catalog deletion |
| Retailer owner | Store, POS, inventory, purchasing, staff membership | Platform-wide administration |
| Retailer staff | Bills, order processing, inventory actions | Settlement settings, store deletion, owner-account changes |
| Supplier owner | Supplier catalog, purchase-order confirmation, dispatch | Retailer settlement policy and platform roles |
| Supplier staff | Assigned supplier catalog and PO operations | Owner-account and settlement-policy changes |
| Delivery partner | Assigned routes, pickup, delivery exceptions, proof of delivery | Catalog, payments, and unrelated customer data |
| Customer | Own profile, address, orders, payments, support | Other users' records and operational controls |

## Notification and integration boundary

All role-specific notifications are emitted through `platformNotifications` with a `notificationType`, target route, read state, and user scope. Push, SMS, WhatsApp, and email adapters should subscribe to this event boundary rather than being embedded in customer, retailer, supplier, or delivery modules. A future WhatsApp adapter can translate a parsed message into the same validated order-intent contract used by the POS/order engine.

## Measurable intelligence surfaces

AI is treated as a decision-support layer, not a generic chatbot. The Admin Control Tower exposes explicit surfaces for demand forecasting, inventory prediction, purchase recommendations, price intelligence, customer recommendations, fraud/anomaly detection, supplier recommendations, sales forecasting, slow-stock detection, and natural-language explanations. Each signal must reference a measurable source metric, a confidence or freshness marker, and a recommended action. Financially important decisions remain human-approved and auditable.

## Security and audit requirements

Protected tRPC procedures enforce role boundaries at the server boundary. Inputs use Zod validation, order and inventory transitions are state-validated, stock and receiving mutations are transactional and idempotent, and sensitive fields are not exposed outside the owning role's scope. Payment verification remains event-based rather than trusting client totals. Financial actions, refunds, inventory adjustments, credit edits, settlement changes, permission changes, and order cancellations must emit an audit record before they are treated as complete. Rate limiting and provider-specific authentication belong at the API gateway/integration adapter boundary.

## Support SLA contract

Every support ticket carries an issue type, priority, status, assigned agent, SLA due time, timeline, and resolution. Admin views should calculate overdue state from `slaDueAt`, preserve the timeline as append-only events, and expose queue-level SLA performance without exposing unrelated customer data.
