# Lokli — Order-level payment receipt and invoice allocation design

**Status:** Design proposal only — not implemented  
**Date:** 11 December 2026  
**Scope:** Retailer POS, multi-invoice COD collections, refunds, cash shifts, payment/refund registers, reports and exports.

## 1. Problem statement

A store order can produce more than one POS invoice. The current COD collection RPC computes the amount already collected across every invoice belonging to the store order, but inserts each order-level collection as one `pos_payments` row against the earliest POS sale for that order.

That preserves one tender row and the aggregate order balance, but the row's `sale_id` is then an implementation anchor rather than proof that the payment belongs exclusively to that invoice. Any consumer that labels the row with the linked sale number can misstate the receipt's business reference. This was observed in the retailer payment/refund consumer audit.

A payment/refund register also needs to show a transaction made in the selected date range even when its linked invoice is older. PR #29 addresses the metadata lookup and period labels; it does not change the underlying order-level receipt model.

## 2. Goals and non-goals

### Goals
- Represent one COD tender/receipt once at the store-order level.
- Preserve the exact store boundary: one receipt belongs to one `store_orders` row and its store.
- Represent how that receipt settles one or more tax invoices without presenting it as multiple collections.
- Link refunds to the original receipt and retain an auditable invoice-allocation reversal.
- Preserve cash-shift semantics: count the physical tender/refund transaction once, not once per invoice allocation.
- Make UI, reports, CSV exports and monthly packs agree on receipt and allocation references.
- Preserve idempotent retries after an uncertain client response.

### Non-goals
- No cross-store receipt or settlement for a multi-store checkout group.
- No automatic rewrite or reallocation of historical payment/refund rows.
- No bank settlement confirmation or payment-gateway implementation.
- No change to GST invoice issuance, tax values or invoice numbering.
- No inventory restock from a financial refund.

## 3. Current verified behaviour

- `record_lokli_order_payment_collection` locks the store order, validates POS permission and COD state, sums payments across all POS sales for that order, and inserts one payment row against the earliest sale.
- The order's paid/COD status is updated from the aggregate order-level paid amount.
- The refund RPC references an original payment row and caps refunds against that payment's remaining refundable amount. For online orders, it aggregates order-level refunds and payments to update the store-order payment status.
- `pos_payment_refunds` references both the payment and its sale. Cash-shift reconciliation counts source payment/refund rows, not invoice allocation rows.
- Multi-store checkout has a parent checkout group but separate store orders; collection and settlement remain store-order scoped.

## 4. Recommended target model

Retain `pos_payments` as the single tender transaction row for compatibility with existing cash-shift triggers and transaction-level idempotency. Add an explicit order-receipt identity for COD receipts and a separate allocation ledger.

### 4.1 Order receipt identity

Proposed table: `pos_order_payment_receipts`

Required fields (subject to schema review):
- `id` — immutable receipt ID.
- `store_id` — store scope.
- `store_order_id` — the one store order settled by this receipt.
- `payment_id` — unique reference to the one existing `pos_payments` tender row.
- `receipt_number` — human-readable, store-unique receipt reference.
- `created_at`, `created_by` — audit identity.
- Optional immutable receipt snapshot fields for order number and customer display reference where required for historical rendering.

Constraints:
- Unique `payment_id`; unique `(store_id, receipt_number)`.
- Composite foreign keys must ensure payment and store order belong to the same store.
- A receipt must not be created for a payment that is not linked to a sale from the same store order.
- The technical `pos_payments.sale_id` anchor must not be displayed as the receipt's invoice allocation.

### 4.2 Invoice allocation ledger

Proposed table: `pos_order_payment_allocations`

Fields:
- `id`, `store_id`, `receipt_id`, `sale_id`, `amount_paise`, `created_at`.
- Composite foreign keys bind receipt, sale and store.
- Positive integer-paise amounts only.
- Append-only after posting; corrections use explicit reversal records rather than silent edits.

Allocation policy:
1. Lock the store order and all its completed POS invoices in deterministic order (`created_at, id`).
2. Compute each invoice's remaining collectible balance using its bill total less prior net allocations (collections less valid refund reversals).
3. Allocate the new receipt oldest invoice first (FIFO) until the receipt amount is fully allocated.
4. Reject if the sum of eligible invoice balances is below the receipt amount.
5. Require the sum of allocation rows to equal the receipt amount exactly.
6. A receipt remains one tender/collection in registers and cash shifts, regardless of allocation-row count.

The FIFO rule is a proposed accounting policy, not an assumption about existing historical data. Obtain owner/accounting sign-off before implementation.

### 4.3 Refund allocation ledger

Proposed table: `pos_order_payment_refund_allocations`

A refund continues to reference one original `pos_payment_refunds` row. Its invoice allocation reversal must be linked to the original receipt allocations and must never exceed the unrefunded allocation for any invoice.

Recommended policy: reverse the original receipt's invoice allocations in reverse allocation order (LIFO reversal), while preserving a direct link from each refund allocation to the allocation it reverses. This is deterministic and auditable; it is not a claim about statutory credit-note treatment. Confirm with the accounting owner before implementation.

Invariants:
- Sum of refund allocation rows equals the refund transaction amount.
- Refund allocations cannot exceed the unrefunded amount of their referenced original allocation.
- A refund cannot be allocated to another store's invoice or another store order.
- Refund transaction is counted once in the cash/refund register; allocation rows are never counted as cash movements.
- A financial refund does not automatically return goods to saleable stock.

## 5. Transaction and concurrency invariants

The future RPC should execute receipt, tender row, receipt identity and allocations in one database transaction.

1. Authenticate and revalidate `pos.sell` (and `payments.refund` for refunds) at the time of mutation.
2. Lock the store order first, then its invoices in deterministic order, then the relevant payment/refund rows. Keep a documented global lock order across collection and refund RPCs to avoid deadlocks.
3. Serialize request IDs with the existing store-scoped advisory lock.
4. On idempotent replay, return the original receipt/refund and its original allocations only when actor, store, order/payment, amount, method, reference and fingerprint match.
5. A reused request ID with any changed payload must fail without writing.
6. Recompute balances under lock; never trust UI-calculated outstanding amounts.
7. Require allocation totals to equal the source transaction amount exactly.
8. Keep cash-shift trigger semantics attached to one tender/refund source row. Do not create one `pos_payments` row per invoice merely to obtain invoice attribution.
9. Store-order and invoice foreign keys must enforce same-store relationships even if an RPC check is accidentally omitted.

## 6. Consumer contract

| Consumer | Required presentation / calculation |
|---|---|
| Retailer collections register | One receipt row, receipt number, store-order number, payment method, amount and tender timestamp. Show invoice allocations in a drill-down, not as duplicate receipts. |
| Order invoice history | Show all invoices and their allocated collected/refunded amounts; show order-level receipt total once. |
| POS invoice print | Show only amount allocated to that invoice, if the business elects to print allocation details. Do not reprint the full order receipt as if it were an invoice payment. |
| Payment/refund detail | Receipt → tender → invoice allocation trace; refund → original payment → reversed invoice allocations. |
| Cash register / shift close | Count one tender transaction and one refund transaction. Never sum allocation rows. |
| Manager review | Review original transaction, receipt reference, allocations and reversals without double counting. |
| Paginated reports / CSV | Export receipt-level rows and allocation-level rows as distinct datasets or clearly distinct sections. |
| Monthly pack | Preserve period transaction date; do not restate a historical invoice's sales period when a later receipt/refund occurs. |
| Multi-store checkout | Keep one independent receipt per store order; parent checkout-group status is an aggregate status only, not a shared receipt. |

## 7. Legacy data and migration safety

- Do not infer that an old payment row belongs to the earliest invoice merely because `sale_id` points there.
- Do not backfill receipt/allocation rows from the technical anchor without reliable order-level source evidence and a reviewed reconciliation rule.
- Existing multi-invoice COD rows should be labelled as legacy order-level collections with invoice allocation unknown until reconciled.
- Preserve original payment/refund IDs, timestamps, cashier identity, amount and cash-shift references.
- Any historical allocation proposal must be a separate, dry-run reconciliation report with before/after totals, exception buckets and owner approval. No in-place ledger edits in this design phase.

## 8. Required regression and staging tests

1. One invoice, one full COD collection → one receipt, one tender row, allocations equal receipt.
2. Multiple invoices, one partial collection → one receipt allocated FIFO across invoice balances.
3. Multiple invoices, several partial collections → each request produces one receipt; cumulative allocations never exceed invoice totals.
4. Exact retry after simulated lost response → same receipt and allocations, no second tender/cash-shift row.
5. Same request ID with changed amount, method, order or actor → rejected, no writes.
6. Concurrent collections against the same order → serialized; no over-collection.
7. Refund after multi-invoice allocation → one refund transaction and allocation reversals bounded by original allocations.
8. Refund retry after lost response → same refund and reversal rows.
9. Concurrent refund and collection → deterministic lock order; no deadlock or balance overrun.
10. Payment/refund register shows one order receipt even when it spans invoices.
11. Invoice drill-down shows exact allocated amounts; receipt total is not repeated per invoice.
12. Cash shift close counts one tender and one refund, not allocation rows.
13. CSV, monthly pack, manager review and UI reconcile to the same transaction IDs and totals.
14. Two stores in one checkout group retain separate receipts, separate cash shifts and separate allocations.
15. Cross-store receipt, invoice, refund and allocation references are rejected by database constraints and RLS/RPC tests.
16. Legacy records remain unchanged and are visibly distinguished from newly modelled allocations.

## 9. Implementation sequence (not authorised by this design)

1. Accounting/product owner signs off FIFO collection allocation and LIFO refund reversal, or supplies a different explicit policy.
2. Build schema and append-only constraints on an isolated branch.
3. Implement RPCs with lock-order, store-boundary and idempotency tests.
4. Update every consumer in Section 6; do not ship a partial migration that changes the meaning of existing rows.
5. Run clean migration replay and database security tests.
6. Run staging parity tests and reconcile register, invoice, refund and cash-shift totals.
7. Prepare a reversible rollout/rollback plan and legacy-data exception report.
8. Only then request approval for staging/production migration and deployment.

## 10. Explicitly out of scope for this PR

No schema migration, RPC change, payment/refund mutation, historical backfill, production or staging deployment, environment change, PR merge, or paid service action is included. This document is an architecture decision proposal pending accounting and owner approval.
