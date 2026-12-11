# SEC-POS-07 — Payment and refund consumer compatibility matrix

**Date:** 2026-12-11  
**Source baseline:** integration candidate `0628e649a7d98c3e9b6dedeb5c4c1cbaf7a9bb28`; read-only development catalog inspection.  
**Scope:** POS receipts, payment/refund UI, order invoice history, cash shifts, manager review, paginated reports, CSV exports, monthly packs and multi-store checkout group.  
**Changes:** Documentation only. No application or database code changed.

## Executive summary

The existing model is store-scoped at the order level, but payment and refund rows are invoice-linked. That distinction is the central compatibility constraint for any future order-level receipt/allocation model.

Three findings require attention:

1. **Confirmed invoice-attribution ambiguity:** order-level COD receipts are attached to the earliest invoice, and downstream invoice-based views can imply the receipt belongs to that tax invoice.
2. **Confirmed date-filter join omission in retailer payment register:** payment rows are filtered by payment creation date, but their invoice lookup is built only from POS sales created in the same selected period. A collection recorded in the selected period against an older invoice can be omitted from the visible collection list. The order invoice history is similarly seeded from period sales, so an order with an old invoice and a recent payment can be absent from that history list.
3. **Confirmed reporting-period semantic mismatch:** the summary card and monthly pack label `net_after_refunds` as net sales, but subtract refunds created in the period from sales created in the period, without requiring the refund to belong to a sale from that same period. It is therefore a period sales-minus-period refunds management metric, not invoice-cohort net sales or net cash collections.

No evidence was found in this audit of aggregate COD double charging. Core order payment/refund calculations sum payment/refund rows across all invoices linked to the store order.

## Compatibility matrix

| Consumer | Current source / linkage | Order-aware? | Compatibility issue / required behavior |
|---|---|---:|---|
| COD collection RPC | `record_lokli_order_payment_collection`; sums all invoice-linked payments for one store order; inserts against earliest sale | Yes for balance; no for receipt identity | Replace implicit earliest-invoice attribution with an order receipt ID and explicit allocation records. Preserve store-order scope and idempotency. |
| POS receipt / print | `SupabasePosTransactions.tsx`; loads payments by selected `sale_id` | No | The first invoice can print an order-level COD collection as its own payment. Show invoice amount separately from order-level receipt(s) and allocation. |
| POS bill browser | `SupabasePosTransactions.tsx`; latest 100 bills; payment rows fetched only for those sale IDs | Invoice-only | Latest-100 behavior is explicit in UI; no all-history search/pagination. Receipt design must not accidentally attach group/order receipts to each invoice. |
| Retailer collection register | `SupabaseRetailerPayments.tsx`; payments filtered by payment `created_at`, sale lookup seeded from sales filtered by sale `created_at` | Partially | **Bug:** payment for an older invoice can disappear when its payment date is in the selected period but sale date is outside it. Resolve payment->sale lookup independently of sale date (or join server-side by payment IDs). |
| Order invoice history | Same component; source order IDs are seeded from period sales, then all invoices for those orders are fetched | Partially | **Bug:** a recent collection for an old invoice/order may not seed an order history group. Seed order groups from payments/refunds as well as period sales, or use an order-scoped RPC. |
| Refund selection / recording | `SupabasePaymentRefunds.tsx`; select original `pos_payments` row; refund RPC caps by original payment amount | Payment-level | Keep refund linked to original receipt/payment, not an arbitrary invoice. UI currently loads only latest 200 payments and 200 refunds; needs pagination or server-side search for durable use. |
| Refund display | Refund rows join/display `sale_id` / sale number | No | Order-level COD refund can inherit the first invoice label. Show original payment receipt ID, source order, invoice allocation(s) and refund ID distinctly. |
| Order invoice history totals | Groups invoices by `source_store_order_id`; sums payments/refunds across invoices | Yes | Good order-level aggregation to preserve. Ensure future allocations do not double-count receipt totals or duplicate them across invoices. |
| Cashier open-shift snapshot | `get_lokli_cash_register`; sum cash POS payments by store + cashier + time since shift open; cash Khata repayments and cash refunds separately | No invoice dependency | Counts each payment/refund row once. Retain payment/refund transaction time, actor, tender and cash-shift attribution. |
| Shift close / reconciliation | `close_lokli_cash_register`; persists cash sales, Khata cash, cash refunds, paid-in/out, expected and variance | Cash-ledger aware | Must continue counting actual cash movement once, independent of invoice allocation. Do not sum invoice allocation rows into cash. PR #23 addresses serialization against shift close; revalidate after merge/staging. |
| Manager shift review | `get_lokli_cash_register_reconciliation` and review RPC | Cash-ledger aware | Uses immutable closed-shift snapshots and manager review state. Receipt migration must not rewrite historical shift totals. |
| Paginated payment/refund reports | `get_lokli_store_report_page` | No | Payment/refund report rows emit `bill_number` from linked sale. Add order receipt identity, source order and allocated invoice details; preserve store scoping and pagination. |
| Downloaded CSV ledgers | `get_lokli_store_report_documents` and `SupabaseRetailerReports.tsx` | No | Same invoice-label ambiguity. Current report export correctly fetches all pages, but its payment/refund join semantics need revision. |
| Sales/GST reports | POS sales and sale-item tax snapshots | Invoice-aware | Tax invoices and GST totals must remain invoice-based and immutable. Receipt/allocation changes must not alter tax invoice amounts or duplicate GST. |
| Monthly report pack | `private.generate_lokli_monthly_store_report_packs`; POS collections, Khata collections, refunds and shift snapshots | Aggregate only | Separate POS tender collections from Khata and supplier payables. Correct the misleading `net_after_refunds` label/definition; do not combine sales-period and refund-period totals as net sales. |
| Multi-store checkout group | Parent `checkout_groups` plus one `store_orders` per store | Status aggregate only | COD is collected per child store order; checkout-group payment status is a derived aggregate. No single cross-store customer receipt or central settlement ledger exists. Keep store-level receipts unless a separately approved platform collection/settlement model is designed. |
| Wallet / online tender | Payment rows can include wallet; online gateway audit says no complete online lifecycle | Payment row only | Wallet/provider flows need their own source-of-funds and refund reconciliation; do not infer external settlement from a POS payment row. Online gateway remains disabled. |

## Detailed confirmed findings

### A. Older invoice / newer payment can be omitted from collection UI

In `SupabaseRetailerPayments.tsx`:
- POS sales are selected by `pos_sales.created_at >= selectedRangeStart`.
- POS payments are selected independently by `pos_payments.created_at >= selectedRangeStart`.
- The collection list only renders a payment when its `sale_id` is present in the sales map built from the period-filtered sales.
- Order invoice history starts with source-order IDs from period-filtered sales.

Therefore a valid payment made this month against an invoice issued last month can be fetched from `pos_payments` but discarded from the rendered collection list because the linked sale was not fetched. The corresponding order may also be absent from invoice history if no invoice for it was created in the selected period.

**Fix direction:** Query payment/refund records for the selected transaction period, collect all referenced sale IDs, and fetch their sale/order metadata without applying the sale-period filter. Build order groups from period sales plus period payments/refunds. Prefer a store-scoped server RPC with cursor pagination for scale.

### B. Net-sales label uses mismatched populations

Both the live development catalog definition of `get_lokli_store_reports` and monthly report pack generator calculate:
- gross sales from POS invoices created in the requested period;
- refunds from refund rows created in the requested period;
- `net_after_refunds = period gross sales - period refunds`.

A refund recorded in December against a November invoice reduces December's sales card/pack, even though it is not a refund against December sales. Conversely, a December invoice refunded in January remains in December gross sales without that later refund in the immutable December pack.

**Fix direction:** Keep period gross sales and period refunds as separate metrics. If a management net-sales measure is required, define whether it is invoice-cohort-based (refunds linked to those invoices, with a restatement policy) or transaction-period cash movement. Do not label the current mixed-population subtraction as net sales.

### C. Cash register must remain independent of invoice allocation

The live development catalog confirms:
- Cash POS payment, cash Khata repayment and cash refund inserts require the signed-in actor to match the ledger actor and an open cashier shift.
- Shift expected cash is opening float + cash POS receipts + cash Khata repayments - cash refunds + paid-in - paid-out.
- Shift close stores the totals and variance; manager review reads that snapshot.
- The cash ledger counts source payment/refund rows, not invoice allocation rows.

The receipt model must not create duplicate cash entries, duplicate shift attribution, or reclassify non-cash tender as drawer cash. Cash refunds continue to be counted when issued, independently of when the original payment occurred.

### D. Multi-store checkout is not one receipt

Checkout creates a parent checkout group and separate store child orders. Payment status synchronization aggregates child statuses, but COD collection is accepted against one store order and requires that store's invoices to be billed. Do not design a platform-wide payment receipt unless Lokli explicitly takes central collection and settlement responsibility.

## Recommended receipt / allocation target

1. **Order receipt:** immutable receipt per collection event, scoped to one store order and store, with cashier, method, amount, reference, request ID/fingerprint, timestamp and source.
2. **Invoice allocation:** separate append-only rows linking receipt to one or more tax invoices; preserve amount allocated and remaining unallocated amount.
3. **Refund linkage:** refund references the original receipt/payment event and records refunded amount/method/time/reason. Invoice allocation reversals must be explicit and auditable.
4. **Tax document separation:** POS tax invoices remain immutable. Payment receipt is a separate document, and must not masquerade as a tax invoice.
5. **Cash control:** cash shift counts receipt transaction once; never sum allocation rows into drawer totals.
6. **Multi-store boundary:** one receipt per store-order by default; no cross-store pooled receipt/settlement without a new product and legal/accounting design.
7. **Legacy compatibility:** preserve old payment/refund IDs and original sale links. Do not auto-allocate historical rows without reviewed reconciliation.
8. **Reporting:** expose receipt ID, source order, invoice number(s), allocated amount, unallocated amount and refund ID as distinct dimensions.

## Acceptance tests

- Payment created in selected period against a sale created before selected period appears in retailer collection register.
- Order invoice history includes the old invoice and new payment for that order.
- Payment/refund row is not silently dropped because sale creation date is outside payment/refund date range.
- Multi-invoice COD receipt appears once in order-level receipt view, not duplicated across invoices.
- Invoice print displays invoice total and explicitly allocated payment amount only.
- Separate order receipt displays collected amount, source order and allocation state.
- Partial collection and multiple tenders reconcile with billed order balance.
- Partial/full refunds remain capped by original receipt and replay safely.
- Cash shift includes each cash receipt/refund once, independent of invoice allocation.
- Monthly pack shows gross sales and period refunds separately; cross-period refund test does not mislabel the result as net sales.
- Store A cannot access Store B receipt/allocation rows.
- Multi-store checkout group aggregates child payment states without merging store ledgers.
- CSV and paginated report outputs match source ledgers and include receipt/order/invoice identifiers.

## Release / verification limits

This audit used static source inspection and read-only development database catalog inspection. No transaction rows were queried or changed, and no real payment/refund was created. No staging E2E was run. Source findings must be revalidated against the final merged integration branch and isolated staging migration replay before code implementation or release.
