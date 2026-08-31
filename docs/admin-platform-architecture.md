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

## Canonical entity relationship map

`User` owns identity and authentication. `Role` and `workspaceMemberships` authorize access to a `Customer`, `Retailer`, `Supplier`, `Manufacturer`, `DeliveryPartner`, or Admin workspace. A `Retailer` owns one or more `Store` records; a `Supplier` or `Manufacturer` owns product supply; `Product` is the canonical identity and `ProductVariant` is the sellable SKU with barcode, pack size, MRP, attributes, tax, and lifecycle. `Category` classifies products. A `Store` owns `Inventory`, whose changes are represented by append-only `InventoryMovement` events. `Customer` owns `Cart`, `Address`, `CustomerCredit`, `Order`, and `Review`; an `Order` owns `OrderItem` records and links to `Payment`, `Delivery`, and optional `Promotion`/`Coupon`. `PurchaseOrder` links retailer demand to supplier catalog terms and `SupplierInvoice`; `Settlement` reconciles money across the platform, retailer, supplier, and delivery partner. `Notification`, `SupportTicket`, and `AuditLog` reference the relevant actor and entity without copying business state.

## Revenue-neutral extension points

Commercial policy is represented as configuration and ledger events rather than hard-coded pricing logic. SaaS subscriptions, transaction fees, delivery fees, supplier services, promotional placements, procurement margins, premium analytics, financial integrations, and group-buying commissions can each be implemented as separate fee rules and settlement entries. The core order, payment, inventory, and settlement contracts remain independent of any single revenue stream.

## Workflow and resilience contract

Before adding a feature, the owning role, event frequency, expected GMV/retention/efficiency/trust impact, cost reduction, training burden, and simpler alternatives must be recorded. Major screens expose loading, empty, error, offline, success, and partial-data states with a next action. Query reads use bounded retries and cache-friendly invalidation; safe edits use optimistic updates with rollback; financial actions remain server-confirmed. Retailer workflows surface connectivity status globally, preserve local draft context, and must never imply that an offline payment or stock mutation succeeded until the server confirms it.
