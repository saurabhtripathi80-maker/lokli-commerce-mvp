# LOKLI Retailer Operating System architecture

## Product boundary

The Retailer module is the operating system for a kirana or local store. It is not a second customer marketplace. The retailer sees store-owned operational data and actions: billing, orders, inventory, procurement, supplier relationships, customers, Khata/Credit, payments, delivery, offers, reports, and business insights.

## Decision-first dashboard

The dashboard prioritizes questions that lead to immediate work: sales for the selected period, orders needing action, stock risk, cash collection, delivery exceptions, estimated gross profit, purchase recommendations, fast-moving products, and store health. Every primary card links to the module that resolves the signal. Vanity metrics and decorative charts are intentionally secondary.

## Module responsibilities

| Module | Primary responsibility | Typical next action |
|---|---|---|
| POS / Billing | Fast barcode/search checkout, customer selection, payment, receipt, returns, and stock deduction | Complete sale or resolve payment |
| Orders | Order lifecycle from new through delivery, cancellation, or failure | Accept, prepare, hand over, or track |
| Inventory | Stock, reorder point, expiry, damage, movement, and risk | Reorder, adjust, or inspect |
| Group Buying / Purchasing | Supplier-facing replenishment and purchase review | Confirm quantity, MOQ, lead time, and supplier |
| Suppliers | Supplier identity, GST, address, and trading context | Open supplier or start a purchase review |
| Customers / Khata | Customer profile, behavior, credit, and reminders | Collect, remind, or review history |
| Payments | Customer and supplier settlements, COD, partial payments, and outstanding events | Collect, settle, or send reminder |
| Delivery | Fulfilment, route status, returns, and COD handover | Track, escalate, or resolve exception |
| Offers / Reports / Insights | Store campaigns, exportable records, and planning signals | Launch, download, or act on recommendation |

## Purchase recommendation contract

The current recommendation helper consumes persisted inventory balances and observed order volume. For each below-reorder-point SKU it estimates daily velocity, expected days remaining, a seven-day cover target, recommended purchase quantity, supplier, and estimated cost. The interface labels this as a planning signal and instructs the operator to confirm supplier MOQ, lead time, seasonality, and open purchase orders before committing.

A production engine should replace the deterministic velocity proxy with an authenticated sales aggregation service and add seasonality, lead time, MOQ, open purchase orders, expiry risk, and supplier reliability. The recommendation contract should remain stable so the UI and purchase workflow do not need to change when the forecasting service matures.

## Permissions and usability

Workspace role membership remains the source of truth for owner, manager, cashier, and stock-associate access. The dashboard exposes role context without hiding operational truth. Primary controls use large touch targets, short labels, direct routes, and progressive disclosure so a shopkeeper can act with minimal typing.

## Data and scale path

The next production steps are to move purchase recommendations, order queues, and inventory movements behind protected store-scoped procedures; maintain append-only inventory and payment events; and add idempotency keys to all stock and settlement mutations. Store, organization, supplier, customer, and user identifiers should be tenant-scoped in every query.
