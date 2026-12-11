# SEC-POS-06 — Order-level COD receipt and invoice allocation audit

**Date:** 2026-12-11  
**Scope:** Read-only trace of multi-invoice COD billing, collection, POS receipt display, payment/refund registers and downloadable ledgers.  
**Environment:** Lokli development Supabase catalog + integration candidate source at `0628e649a7d98c3e9b6dedeb5c4c1cbaf7a9bb28`.  
**Changes made:** Documentation only. No database writes, payments, refunds, migrations, deployments or production changes.

## Executive finding

The current system correctly computes COD outstanding at the **store-order level** across all POS invoices, but physically stores each order-level collection as a `pos_payments` row attached to the **earliest POS invoice** for that order. Multiple partial invoices are supported, while the payment row has no explicit order-level receipt identity or invoice-allocation ledger.

This is a confirmed accounting-reference ambiguity. Aggregate order collection calculations sum payments across every invoice linked to the store order, but receipt and ledger consumers display the payment under the invoice foreign key. A payment collected against the whole order can therefore appear as if it belongs only to the first tax invoice.

## Traced paths and evidence

### 1. Partial billing creates multiple invoices

- `private.create_lokli_order_pos_partial_sale` creates a separate `pos_sales` row for each partial COD billing action.
- `private.sync_online_order_billed_total` aggregates completed invoice totals back to `store_orders.billed_total_paise` and updates billing status.
- The one-sale-per-order index was removed to permit multiple invoices; order-item and request uniqueness protections remain.
- The POS billing UI `client/src/components/SupabaseOrderBilling.tsx` invokes the partial-sale RPC for COD and creates invoices without collecting COD at invoice time.

### 2. Order-level collection is attached to the first invoice

- `public.record_lokli_order_payment_collection` validates the COD order, requires all accepted quantities to be billed, sums previous `pos_payments` through all `pos_sales` for the order, and caps collection at the order-level outstanding amount.
- When inserting a new payment, it selects one `pos_sales.id` using `ORDER BY created_at ASC, id ASC LIMIT 1` and stores the payment in `pos_payments.sale_id`.
- `pos_payments` contains `sale_id`, `store_id`, method, amount, reference, cashier, request ID and fingerprint; it has no `store_order_id` or receipt-level parent.
- This is sufficient for aggregate COD balance calculations, but it does not represent the receipt's order-level scope or an explicit allocation across invoices.

### 3. User-facing consumers inherit the invoice label

- `client/src/components/SupabasePosTransactions.tsx` loads payment rows by `sale_id` and prints them in the selected POS receipt. The earliest invoice can consequently display the order-level COD receipt as though it were its invoice payment.
- `client/src/components/SupabaseRetailerPayments.tsx` groups invoices by source order and sums payments across those invoices for its order history. That grouped view is order-aware.
- The same component's collection register still uses the linked sale number as the payment reference.
- `client/src/components/SupabasePaymentRefunds.tsx` selects an original payment and displays its linked sale number. Refund records also retain `sale_id`.
- `get_lokli_store_report_page(..., 'payment_ledger', ...)` joins payment to `pos_sales` and emits `sale_number` as `bill_number`.
- `get_lokli_store_report_page(..., 'refund_ledger', ...)` similarly labels a refund using its linked sale number.
- `get_lokli_store_report_documents` repeats the same payment/refund-to-sale-number mapping for document exports.
- CSV columns currently call the field `bill_number`; there is no order-level receipt number or invoice-allocation detail.

### 4. What is currently correct / not established as defective

- COD balance and final paid status are computed from all payments for the store order, not just the first invoice.
- Refund limits are enforced per original payment. For online-order refunds, order payment status is aggregated across linked invoices.
- GST/output-tax reports derive taxable value and tax from POS invoice lines; payment rows are not added to GST sales.
- The order invoice-history panel displays order-level billed, collected and refunded totals across the invoice group.
- This audit did not establish an aggregate double-counting defect in the core order-level COD balance calculation.
- The current collection RPC accepts one store order at a time. Checkout-group payment status is synchronized across child store orders, but this is not a single cross-store customer receipt or settlement ledger.

## Confirmed issue

**Severity: Medium — financial-document clarity and audit traceability.**

An order-level payment is represented as a payment against the first invoice solely because the schema requires a `sale_id`. Reports, receipt printouts and refund selection screens then expose that invoice number. This can mislead a retailer, customer, accountant or auditor about which tax invoice(s) the payment settles.

This is not evidence that the customer was charged twice or that the aggregate COD balance is wrong. It is a reference/allocation-model gap.

## Recommended target model — design only, not implemented

Do not silently spread a collection over invoice rows or relabel the first invoice. Introduce an explicit order-level receipt record, scoped to one store order and store, with immutable cashier, method, amount, reference, request ID/fingerprint and timestamps. Then define a separate allocation ledger linking that receipt to one or more POS invoices.

Required invariants:

1. Receipt total is positive and cannot exceed the store-order's outstanding billed balance.
2. Sum of invoice allocations cannot exceed receipt amount or each invoice's unpaid balance.
3. Receipt amount = allocated amount + explicitly unallocated amount; no implicit allocation.
4. Allocation is deterministic and auditable (e.g. oldest invoice first) only if the business owner approves that policy.
5. Partial collections, multiple receipts, split tender, refunds and retry/idempotency all preserve the original order scope.
6. Refunds link to the original receipt and, where relevant, its allocations; refunding money must not silently create stock returns.
7. Every report distinguishes **order receipt number**, **source order number**, **invoice number(s)** and **allocated amount**.
8. POS tax invoices remain immutable tax documents; a separate payment receipt references the order and the invoice(s) settled.
9. Multi-store checkout groups retain separate store-level receipts unless a future platform-level collection/settlement design is explicitly specified.
10. Migration must preserve historical payment rows and their original invoice links; historical data must not be auto-reallocated without a reviewed reconciliation.

## Required acceptance tests before implementation

- One COD order, one invoice, one full collection.
- One COD order, multiple invoices, one full order-level collection.
- Multiple partial collections across multiple invoices.
- Collection split across tender methods and uncertain-response retry.
- Same request ID with changed cashier, amount, method, reference or order.
- Partial and full refund against one receipt; retry after final refund.
- Receipt and invoice printouts show distinct document identities.
- Payment/refund ledger CSVs show order and receipt references without falsely implying invoice allocation.
- Order-level balance and checkout-group payment status reconcile across multiple store orders.
- Store A cannot read or mutate Store B's receipts or allocations.
- Existing legacy payments remain visible and reconcilable.

## Next action

Before writing schema or application code, prepare a compatibility matrix for all payment/refund consumers and choose the approved allocation policy. Then implement the receipt/allocation model in a separate task branch with reversible migration, historical compatibility, pgTAP coverage and UI/report updates. Keep COD collection on the current path until the replacement is staged and reconciled.

## Verification limits

This was a static source trace plus read-only development catalog inspection. No production or staging dataset was used to calculate actual affected transaction counts. No real receipt, payment or refund was created or changed. The branch-level source and live catalog must be reconciled against the final approved integration candidate before implementation.
