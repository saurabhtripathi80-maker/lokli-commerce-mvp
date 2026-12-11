# Lokli — Supplier invoice/GRN reconciliation and payment-reversal audit

**Date:** 11 December 2026  
**Status:** Read-only code audit; findings require isolated fixes and tests  
**Base:** `integration/production-readiness-2026-12-10`

## 1. Executive summary

The supplier procurement path already has meaningful controls: PO/dispatch quantity caps, dispatch-scoped invoice lines, GST amount checks, GRN accepted/damaged quantities, batch provenance, invoice review, supplier payment ledger reconciliation, duplicate bank-reference checks and statement comparison.

Two focused correctness gaps were identified in the inspected SQL:

1. **Supplier tax-invoice acceptance compares invoice quantities against all GRNs for the PO item, rather than the GRN quantity for the exact dispatch item referenced by that invoice line.** Since a PO item can be dispatched in multiple partial dispatches and invoice lines carry `dispatch_item_id`, this can allow one dispatch's receipt to satisfy another dispatch's invoice review.
2. **Supplier payment-reversal idempotent replay checks only that the key belongs to the same payment.** It does not bind the replay to the original actor, amount or normalized reason/reference. Reusing the same key for a different reversal payload can return the old reversal as a duplicate instead of rejecting the changed request.

These are code-path findings, not evidence that either condition has occurred in production. No production data was read or changed.

## 2. Finding SUP-INV-04 — invoice review receipt matching is too broad

### Evidence
- `purchase_order_dispatch_items` has its own row ID and records `dispatch_id`, `purchase_order_item_id` and `quantity_dispatched`.
- `purchase_goods_receipt_items` stores both `dispatch_item_id` and `purchase_order_item_id`, with accepted/received/damaged quantities.
- `purchase_supplier_invoice_items` stores both `dispatch_item_id` and `purchase_order_item_id`; invoice submission checks the line's dispatch item belongs to the invoice's dispatch and caps invoiced quantity at that dispatch item's dispatched quantity.
- In `private.review_lokli_supplier_tax_invoice`, the acceptance loop groups invoice lines by `purchase_order_item_id` and joins receipt items using only `ri.purchase_order_item_id=ii.purchase_order_item_id`, filtering receipts to the overall PO. It does not join `ri.dispatch_item_id=ii.dispatch_item_id`.
- The review then compares this PO-wide accepted quantity with each invoice line's invoiced quantity.

### Impact scenario
A PO line is dispatched in two separate dispatches, each with its own supplier invoice. A GRN accepts quantity from dispatch A. When invoice B is reviewed, the PO-wide accepted quantity from dispatch A can contribute toward satisfying invoice B's quantity check, even if dispatch B's own goods have not been accepted. Conversely, one receipt quantity can be counted against multiple invoice reviews. This undermines dispatch-to-invoice-to-GRN traceability and may permit an invoice to be marked matched when its own dispatch has insufficient accepted quantity.

### Recommended correction
- Group invoice rows by `dispatch_item_id` (and retain SKU/PO item integrity).
- Join GRN items on exact `ri.dispatch_item_id=ii.dispatch_item_id`.
- Restrict receipt parent to the invoice's exact dispatch (or prove the dispatch-item relationship with a composite FK).
- Compare accepted quantity for that dispatch item with invoice quantity; keep damaged quantity visible as variance.
- Add a controlled review test with one PO item, two partial dispatches, two invoices, and receipt accepted only for the first dispatch. The second invoice must not be marked matched based on the first dispatch's GRN.
- Add a positive case with multiple GRNs/partial receipts against the same dispatch item if the workflow supports it.

Do not alter historical invoice reconciliation status automatically. A future correction should provide a dry-run list of invoices whose review flags/status might change and require owner/accounting approval.

## 3. Finding SUP-PAY-03 — reversal idempotency does not bind request payload

### Evidence
- `purchase_supplier_invoice_payment_reversals` has a globally unique `idempotency_key`, payment ID, invoice ID, amount, reason, optional reversal reference and `reversed_by`.
- `private.record_lokli_supplier_invoice_payment_reversal` locks the original payment and invoice and revalidates current retailer owner/admin permission.
- Existing-key replay selects the existing reversal ID and payment ID. It rejects only when the key is attached to a different payment, otherwise returns `duplicate_request=true`.
- The replay branch does not compare `p_amount_paise`, normalized `p_reason`, reversal reference or current actor with the stored reversal row.
- New reversal requests are correctly capped against the unreversed amount of the original payment and reconcile the invoice's net payment ledger before posting.

### Impact
If a client retries with a reused key but a changed amount, reason, reference or actor, the RPC can report the earlier reversal as a successful duplicate instead of surfacing a payload mismatch. This does not create a second reversal, but it weakens audit clarity and makes an accidental changed-payload retry appear accepted.

### Recommended correction
- On duplicate key, load the full stored reversal row.
- Require exact match on payment, invoice, amount, actor and normalized reason/reference (or a canonical request fingerprint).
- Return the original reversal only for an exact replay; raise a controlled validation error for any changed payload.
- Preserve the current row locks, unreversed-amount cap, ledger reconciliation and owner/admin permission check.
- Add pgTAP assertions for exact replay, changed amount, changed reason, changed reference, changed actor, cross-payment key reuse and concurrent retry.
- Confirm whether reference normalization is appropriate for cheque/bank transfer methods; do not silently rewrite the stored original reference.

## 4. Existing controls retained

- Supplier invoice total equals taxable amount + actual tax components + cess + round-off.
- Invoice lines are unique per invoice/dispatch item and line totals reconcile to stored tax amounts.
- Invoice submission validates dispatch membership, dispatch quantity ceiling, PO price/taxable amount variance flags, GST-rate variance flags and complete dispatch line coverage.
- Supplier payment posting reconciles payment ledger against invoice paid amount, blocks unresolved disputes, reserves issued adjustment notes, caps payment to available balance and checks duplicate UPI/NEFT/RTGS/IMPS references for the retailer-supplier pair.
- Payment reversal has a per-payment unreversed amount cap and updates invoice paid amount.
- Supplier statement reconciliation checks invoice number uniqueness within the trading pair and compares invoice date, invoice total, paid amount and due date.

## 5. Other review notes (not confirmed defects)

- GST tax arithmetic and state-specific GST mode checks should continue to be validated with real sample invoices and accounting review; this audit did not certify GST compliance.
- Statement reconciliation is a snapshot comparison of supplied statement values. It does not independently verify bank settlement or supplier-issued credit-note documents.
- Payment reversal is a Lokli ledger reversal record; it is not proof that money was returned to the supplier.
- Supplier adjustment-note application and physical supplier returns remain separate workflows.
- No live supplier invoice, payment, reversal or statement rows were inspected.

## 6. Acceptance tests before release

1. One PO item with two partial dispatches and separate invoices; receipt on dispatch A cannot satisfy invoice B.
2. Partial accepted/damaged GRN quantities are matched only to their originating dispatch item.
3. Multiple GRNs for one dispatch item aggregate correctly without crossing dispatch boundaries.
4. Invoice with insufficient own-dispatch accepted quantity remains variance/pending and cannot be treated as matched.
5. Exact supplier payment reversal retry returns the original reversal.
6. Same reversal key with changed amount/reason/reference/actor is rejected.
7. Same key for another payment is rejected.
8. Concurrent reversal attempts cannot exceed unreversed payment amount.
9. Invoice paid amount equals sum(payments) less sum(reversals) after every transaction.
10. Supplier statement paid amount comparison remains consistent after reversal.
11. Cross-organisation/store access and unauthorised reversal attempts fail.
12. Clean migration replay and database security regression suite pass.

## 7. Explicitly not done

This audit does not modify SQL, schema, invoice statuses, payment/reversal rows, supplier credits, statements, staging or production. No migration, deployment, PR merge or historical backfill was performed.
