# Lokli Returns, Refunds and Inventory Contract — Design Only
Date: 11 Dec 2026
Status: Proposed design; product/accounting approval required before implementation.

## 1. Purpose and non-negotiable separation
Lokli must model three related but distinct events:
1. **Commercial return request** — customer asks to return an item or report a problem.
2. **Physical goods disposition** — store confirms goods were physically received, inspected and classified.
3. **Financial adjustment** — store authorizes and records a refund, replacement, credit note or no-refund outcome.

None of these events implies the others automatically. In particular:
- A refund must never increase sellable inventory.
- A physical receipt must never automatically refund money.
- A return request must never alter stock or financial ledgers.
- Only accepted, sellable quantity may be posted into a return-origin inventory batch.
- Damaged, expired, unsafe, incomplete or unverified goods remain quarantined or rejected and are not sellable.

## 2. Proposed workflow / state machine
### Return case
`requested → retailer_review → approved_for_collection OR rejected`
`approved_for_collection → received_partial OR received_complete`
`received_* → inspection_pending → inspected`
`inspected → closed`

A request may also be cancelled before physical receipt. Rejection/cancellation must retain the reason and actor. Partial returns must record each SKU/quantity independently.

### Per-line physical disposition
`awaiting_receipt → received → inspection_pending → sellable_accepted | quarantine | rejected | missing`

The disposition is per returned line and quantity, not only per return case. Mixed outcomes are allowed: e.g. 2 units accepted and 1 quarantined.

### Financial resolution (independent state machine)
`not_reviewed → eligible → approved → refund_pending → refunded`
Alternative terminal/partial outcomes: `replacement_issued`, `store_credit_issued`, `no_refund`, `rejected`.
Partial refunds and multiple return lines must preserve a per-line amount allocation. A return can have physical disposition complete while financial resolution remains pending, and vice versa.

## 3. Source-of-truth and lineage
Every return line must link to:
- Original store order and exact POS sale/invoice line where applicable.
- Store, SKU/product, quantity sold, quantity previously returned, and quantity requested.
- Original batch/lot where the sale ledger can identify it; otherwise explicitly mark source batch unknown.
- Request, receipt, inspection and financial resolution actors/timestamps.
- Reason codes, notes and evidence references, with private storage access scoped to the store and customer.
- Idempotency request IDs for receipt, disposition posting and financial posting.

Do not infer original batch lineage from SKU alone. Where FIFO sale consumption spans multiple batches, preserve exact consumption allocations if available; otherwise return-origin stock must be marked as source-batch-unresolved and costed under an approved policy.

## 4. Inventory posting rules
- Receipt creates a non-sellable pending-return/quarantine quantity, never available quantity.
- Inspection records accepted sellable, quarantine, rejected and missing quantities; total disposition cannot exceed physically received quantity.
- Only `sellable_accepted` quantity can create a new return-origin batch.
- Return-origin batch records store, SKU, source return line, inspection actor, accepted quantity, disposition timestamp, cost basis and provenance status.
- Batch posting and inventory balance update must be atomic and idempotent.
- Quarantine/rejected quantities must be visible in a separate non-sellable balance and excluded from customer catalogue, POS availability and replenishment sellable quantity.
- No generic positive adjustment may be used to emulate a customer return.
- Existing legacy POS refund helper must stop directly incrementing `retailerInventoryBalances.availableQuantity` only after the replacement workflow is implemented, verified and safely cut over. Do not remove the old path in isolation.

## 5. Financial posting rules
- Financial refund must reference the original payment/receipt and return case/line; cumulative refunds cannot exceed refundable paid amount after prior refunds, discounts, credits and charge adjustments.
- COD collection, online payment, split payment, store credit and cash refund have different settlement implications and must not be conflated.
- A refund may be approved without physical restock where policy permits (e.g. missing/damaged delivery), but it still creates no inventory.
- A physical return may be accepted without refund only where approved policy permits; it still requires a documented financial outcome.
- Refund idempotency binds original payment, return line/case, actor, amount, method and normalized reason/reference.
- Do not post supplier credit notes or supplier payment reversals as a side effect of customer returns.

## 6. FIFO COGS and profitability
Accounting owner must decide:
- Whether accepted return stock reverses original COGS at original consumed batch cost, current replacement cost, or a separately approved return valuation.
- How to treat items whose original sale consumed multiple FIFO batches.
- Whether damaged/quarantined goods remain inventory at zero/adjusted value or are written off, and who authorizes the write-off.
- How refund without physical return affects gross sales, refunds and gross profit.
- How discounts, tax, delivery charges and partial returns allocate to refund lines.
- Whether a restocked unit re-enters FIFO as a new return-origin batch or reverses the original batch consumption. Proposed safer default: create a new immutable return-origin batch with explicit link to original consumption allocation; do not rewrite historical FIFO consumption snapshots.

Until policy is approved, profitability reports must disclose that refund and physical-return COGS reversal are not fully modelled. Do not silently net refunds against FIFO gross profit.

## 7. Permissions
- Customer: create/view own return request and provide evidence.
- Store staff: view assigned store cases, record physical receipt; cannot approve own refund beyond assigned authority.
- Inspector/manager: record disposition; only manager or approved role can accept sellable stock.
- Cashier/finance role: execute approved refund through original payment channel/approved cash workflow.
- Store owner/admin: override only with reason and audit event.
- Platform admin: support visibility only, no silent stock or financial mutation.
Every mutation derives store scope from authenticated server-side membership and validates order/payment ownership. Never trust browser-supplied store, actor, role or customer IDs.

## 8. Reconciliation invariants
For each return line:
- requested quantity ≤ sold quantity minus prior accepted/requested quantity, subject to policy for rejected/cancelled cases.
- received quantity ≤ approved/requested quantity unless manager override is logged.
- accepted + quarantine + rejected + missing = received quantity.
- total refund allocation ≤ refundable amount.
- sellable batch quantity = accepted sellable disposition quantity.
- sellable balance increase = posted return-origin batch quantity; never refund amount or request quantity.
- one idempotency key cannot post two receipts, dispositions, batches or refunds.
- order/payment/refund ledger and inventory ledger reconcile independently and cross-reference the same return case.
- Store A cannot read or mutate Store B's return case, batch, refund, evidence or customer data.

## 9. Required test matrix
1. Refund-only, no physical return: financial ledger changes, stock remains unchanged.
2. Physical return received, inspection pending: quarantine/pending only, sellable unchanged.
3. Partial sellable acceptance: batch and sellable balance increase by accepted quantity only.
4. Mixed sellable + quarantine + rejected: totals reconcile; only accepted quantity sellable.
5. Return with no known source batch: source lineage explicitly unknown; approved cost policy applied.
6. Multiple FIFO source batches: exact source allocations retained; no historical consumption rewrite.
7. Partial refund after previous refund: cumulative cap enforced.
8. Refund request retried after lost response: exact idempotent replay; changed payload rejected.
9. Receipt/disposition posting retried: no duplicate batch or balance movement.
10. Refund and physical disposition in either order: no implicit coupling.
11. Store staff/customer/manager/finance roles: least-privilege checks.
12. Cross-store ID substitution for case/order/payment/batch/evidence: denied.
13. Damaged/expired return: quarantined/write-off workflow; no sellable quantity.
14. Cancellation/rejection before receipt: no stock or financial posting.
15. Existing legacy POS refund path: no double restoration during cutover.
16. Cash, UPI/card, COD and split tender: correct settlement and refund references.
17. Profitability reports: refund and return COGS treatment clearly represented and reconciled.

## 10. Product/accounting decisions required
Implementation is blocked until an authorized product/accounting owner confirms:
1. Return eligibility window and category exclusions (perishable, opened, damaged, wrong item, short delivery).
2. Whether a customer may request return, refund-only, replacement or store credit; who bears delivery/collection cost.
3. Who may approve returns, inspect goods, accept sellable stock and authorize refunds; separation-of-duties thresholds.
4. Whether refunds can precede physical receipt for missing/damaged delivery.
5. COD and split-tender refund method and approval rules.
6. FIFO cost reversal/return-batch valuation and write-off accounting.
7. Treatment of discounts, tax, delivery fees, loyalty points and credit/khata balances.
8. Evidence retention, privacy, customer notification and dispute/appeal process.
9. Whether returns are supported for legacy POS cash sales without a customer/order record.
10. Multi-store customer identity semantics and return visibility.

## 11. Safe implementation sequence
1. Approve policy and accounting decisions above.
2. Inventory all current refund and stock-restoration paths (legacy Drizzle and Supabase RPCs); map each to ledger/batch tables.
3. Implement schema and server-side RPCs in isolated staging only, with store-scoped authorization and idempotency.
4. Add pgTAP and application tests for all invariants and legacy path cutover.
5. Run empty-database migration replay and upgrade-path tests from a representative existing schema.
6. Run staging E2E across POS, online order, COD, split tender, partial return, refund and stock reconciliation.
7. Reconcile existing inventory/refund balances before enabling the new workflow.
8. Cut over behind a feature flag; disable old direct stock restoration only after parity is demonstrated.
9. Complete retailer UAT and rollback rehearsal before production rollout.

## Status
**DESIGN COMPLETE / IMPLEMENTATION BLOCKED ON POLICY APPROVAL.**
This document does not authorize schema changes, migrations, live writes or deployment. No code or data was changed.
