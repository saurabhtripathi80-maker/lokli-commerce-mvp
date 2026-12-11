# Lokli — Customer return, refund and restock gap audit

**Date:** 11 December 2026  
**Status:** Read-only code/schema audit; no implementation  
**Scope:** Customer order returns, retailer intake, item inspection, inventory quarantine/restock, POS refund linkage and audit/reporting.

## 1. Executive finding

The repository has separate financial refund capability and order cancellation/reservation-release capability, but no complete customer physical-return workflow was found in the inspected integration branch.

A refund is a money movement. It does not prove that goods physically came back, were inspected, are saleable, or were returned to the correct inventory batch. The existing refund RPC records a refund against a payment and sale; it does not create a return case, item-level condition decision, quarantine record, inventory batch, or stock-restock movement.

Do not treat this as a confirmed exploit or claim that all returns are impossible: this is a workflow-completeness gap based on the inspected repository paths. Search and trace additional legacy/admin flows before implementation.

## 2. Verified existing behaviour

### 2.1 Customer order fulfilment and cancellation
- `manage_lokli_store_order` reserves available store inventory when an order is accepted.
- Reject is permitted only while the order is newly placed; no stock reservation has yet been created at that stage.
- Cancellation is permitted from accepted, preparing and ready-for-dispatch states. It releases each positive `reserved_quantity` through an inventory movement of type `release`, then zeroes the order item's reservation and marks its fulfilment state `released`.
- A separate guard prevents ordinary order cancellation after billing has started, an invoice total exists, or any order-item billed quantity is positive. Invoice reconciliation is required instead.
- Delivery completion requires the order to be billed and out for delivery, plus customer OTP verification (and the applicable delivery assignment/manager authorization path).
- Billed order quantities are marked fulfilled on successful delivery.

### 2.2 Financial refunds
- `pos_payment_refunds` is a separate financial ledger linked to a POS payment, sale and store.
- `record_lokli_pos_payment_refund` requires authenticated refund permission, a completed POS sale, a positive amount, supported refund method, reason and request ID.
- Refund amount is capped by the original payment less prior refunds; request IDs are store-scoped and payload-fingerprinted for retry safety.
- Online store-order payment status is updated from refund rows. The refund function does not perform a physical item inspection or inventory restock.
- Refund ledger access is permission-scoped; direct authenticated writes are revoked and the SECURITY DEFINER RPC is the write path.

### 2.3 Inventory inward controls
- Saleable stock inward is intended to be backed by a batch/lot and an inventory movement.
- Generic unbacked inward, positive physical-count adjustment and generic customer-return stock increase are restricted by the later inventory hardening work (PR #18).
- The dedicated manual batch inward function creates a batch and linked inward movement, but it is a general stock-inward workflow, not proof of a customer return and should not be used as a shortcut for returns.
- Supplier GRN creates batch/lot records from dispatched purchase quantities; that is a supplier receipt workflow, not a customer return workflow.

## 3. Missing workflow capabilities to implement

No dedicated, end-to-end workflow was identified in the inspected code for:
1. Customer initiating a return request against a delivered order and eligible order item/quantity.
2. Return-window, item-category and order-state eligibility rules.
3. Retailer acceptance/rejection with reason and immutable event history.
4. Physical handover/intake confirmation and returned quantity reconciliation.
5. Condition inspection (sealed, saleable, damaged, expired, incomplete, wrong item, suspected tampering).
6. Quarantine location/status that is excluded from available/saleable stock.
7. Manager approval for restock or disposal, with evidence and reason.
8. Restock into a new traceable inventory batch linked to the original sale/order item and return case.
9. Separate stock outcome from financial refund outcome (refund due, pending, partial, completed, rejected).
10. Linkage from a refund to the accepted return case and returned quantities where applicable.
11. Return/refund/stock reconciliation in retailer reports, CSV and monthly packs.
12. Role-scoped customer and retailer UI, notifications and retry-safe APIs.

## 4. Recommended target workflow

### Phase A — return request and authorization
- Customer can request a return only against an eligible delivered order item and a quantity no greater than delivered minus previously returned quantity.
- Store order, item, store and customer identity are resolved from trusted database relationships; do not trust client-supplied store IDs or sale IDs.
- Enforce a configurable return window and item/category policy. Keep policy configuration separate from the transaction ledger.
- Every state transition is an append-only event with actor, timestamp, reason and optional evidence.
- Retailer can accept, partially accept or reject with a mandatory reason for rejection.

### Phase B — physical intake and inspection
- Record the physical handover separately from customer request acceptance.
- Intake quantity cannot exceed accepted and outstanding request quantity.
- Inspection is item/quantity-level, not just order-level.
- Condition outcomes should include at least: `saleable_sealed`, `saleable_opened` (only if category policy allows), `damaged`, `expired`, `incomplete`, `wrong_item`, `quarantine_review`.
- Any uncertain, damaged, expired or incomplete item enters quarantine and never increases saleable stock.
- Require reviewer identity, inspection note and optional photo/evidence object path; evidence storage must be private and store/customer scoped.

### Phase C — inventory disposition
- A manager-authorized disposition chooses restock, quarantine hold, supplier claim or disposal.
- Restock creates a new return-origin inventory batch; never silently increment the original batch or overwrite the original sale/lot history.
- The return batch must preserve original SKU, store, source order item, source sale/invoice, return case, inspected quantity, accepted quantity, condition, unit cost basis (where available), received date and expiry date.
- Expired goods cannot enter saleable stock. Existing batch expiry/FEFO guards must apply to return-origin batches too.
- Quarantine and disposal are auditable non-saleable outcomes; they must not be represented as ordinary inward stock.
- Inventory movement, batch and return disposition must be one atomic transaction with strict store-scoped foreign keys and idempotency.

### Phase D — financial outcome
- Refund is a separate decision from physical disposition. A customer may receive a refund even if returned goods are quarantined or disposed; conversely, a physical return does not prove that a refund was issued.
- Refund amount is capped by the eligible original payment and any previous refunds/credits; avoid duplicate refund across multiple return cases.
- Refund transaction remains one payment/refund row for cash-shift reconciliation. Return item allocations must not be counted as cash transactions.
- For online payments, provider refund initiation and provider webhook reconciliation remain blocked until the payment gateway lifecycle is fully implemented and verified.
- For COD, define whether a refund is cash/UPI/bank transfer and capture the actual payout reference; do not mark a refund complete merely because it was approved.

## 5. Suggested data model (design only)

Names are illustrative; inspect existing schema and naming conventions before creating anything.

- `customer_return_cases`: one request/case per order, customer and store; unique request/idempotency key; status and return-policy snapshot.
- `customer_return_items`: order-item/SKU reference, requested/accepted/received/inspected/restocked quantities, reason and disposition status.
- `customer_return_events`: append-only case and item transitions with actor, role, timestamp, note and metadata.
- `customer_return_inspections`: item/quantity-level condition, reviewer, inspection timestamp, evidence reference and decision.
- `customer_return_dispositions`: immutable restock/quarantine/disposal/supplier-claim decisions and approver.
- `inventory_batches`: extend with a source-return-item/case relationship (or a normalized source table) so a restock batch is traceable to the original sale and return.
- `pos_payment_refunds`: retain as the financial refund ledger; add an explicit nullable return-case linkage only if accounting/product design confirms one refund may cover multiple returned items/cases. If so, use a separate refund allocation table to avoid ambiguous one-to-many semantics.

All relationships must enforce same-store boundaries with composite foreign keys where feasible. RLS and SECURITY DEFINER functions need explicit `search_path`, narrow grants and active membership/permission revalidation.

## 6. Non-negotiable invariants

1. Requested, accepted, received, inspected and restocked quantities are distinct; no stage may exceed the prior authorized quantity.
2. Sum of return quantities for an order item cannot exceed delivered quantity less prior accepted/received returns.
3. No uninspected item can become saleable stock.
4. Damaged, expired, incomplete or uncertain items cannot enter saleable stock.
5. Restock requires a new batch with source return/order-item provenance.
6. A refund never creates stock; a restock never creates a refund.
7. Refund totals cannot exceed eligible original payment amount less prior refunds.
8. A repeated idempotency key with a different actor, case, item, quantity, reason or disposition payload must fail.
9. Same-store ownership must be enforced in database constraints and server-side authorization, not only UI filtering.
10. Customer, retailer, staff and manager roles see only the case/evidence fields permitted to them.
11. Cash shifts count one actual refund transaction once; return item allocations and inventory movements are excluded from cash totals.
12. Original invoice, sale, payment, refund and inventory ledger history is immutable; corrections are explicit compensating records.

## 7. Required acceptance tests

- Eligible delivered order item can create a return request; placed, rejected, cancelled and undelivered orders cannot.
- Requested quantity greater than delivered outstanding quantity is rejected.
- Duplicate request retry returns the original case; changed-payload reuse is rejected.
- Retailer acceptance/rejection and customer notifications are correctly scoped.
- Partial acceptance and partial physical intake reconcile correctly.
- Inspection outcomes route saleable, quarantine, damaged, expired and incomplete goods correctly.
- Uninspected/quarantined/expired stock is excluded from marketplace and POS saleable availability.
- Restock creates a new batch linked to the source order item and return case; no generic inward bypass.
- FEFO/expiry guards work for return-origin batches.
- Cross-store and cross-customer access attempts fail.
- Refund can be partial and is capped across all related return cases.
- Refund retry does not create a second payment/refund/cash-shift row.
- Physical return without refund and refund without physical restock are represented distinctly.
- CSV, reports, monthly packs, stock ledger, cash shift and order history reconcile.
- Evidence storage denies unauthorized read/write/delete and revalidates current membership.
- Concurrent return requests/intake/restock/refund cannot exceed item/payment limits.

## 8. Implementation sequence

1. Product/accounting owner approves return window, category exclusions, opened-item rules, customer-vs-retailer initiation, refund policy and COD payout methods.
2. Inspect all legacy routes, RPCs, tables and storage buckets to confirm no alternate return workflow exists.
3. Build an ERD and transaction/lock-order design; confirm whether refund can span multiple returned items.
4. Implement schema and RPCs on a separate task branch with pgTAP tests.
5. Implement customer and retailer UI plus notifications and private evidence storage.
6. Update stock availability, POS, reports, exports, monthly packs and cash-shift consumers.
7. Run clean migration replay, security tests, staging E2E, reconciliation and UAT.
8. Request explicit approval before any staging/production migration or deployment.

## 9. Explicitly not done

This audit does not create return cases, modify inventory, issue refunds, change schema/RPCs, backfill history, deploy, merge a PR or alter any live database. Do not use manual batch inward as a substitute for the missing return workflow.
