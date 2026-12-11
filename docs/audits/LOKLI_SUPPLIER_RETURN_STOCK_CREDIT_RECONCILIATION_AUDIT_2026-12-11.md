# Lokli — Supplier return, stock and credit reconciliation audit

**Date:** 11 December 2026  
**Status:** Read-only audit and design recommendations  
**Scope:** Supplier PO/dispatch/GRN, purchase invoice intake, inventory batches, supplier adjustments, payment/reversal ledger and supplier statement reconciliation.

## 1. Executive finding

The inspected integration branch has a substantial supplier procurement and financial-control foundation:
- PO → supplier dispatch → store GRN with quantity caps and batch/lot provenance.
- Purchase invoice OCR/intake with human review and controlled GRN conversion.
- Supplier invoice review/dispute, credit/debit adjustment notes and SKU-level reservation/balance controls.
- Supplier payment ledger, payment reversal ledger and statement reconciliation.
- Idempotency and duplicate UPI/UTR reference protections in the supplier payment path.

However, no dedicated end-to-end supplier physical-return workflow was identified in the inspected migration inventory or supplier UI/RPC paths. Supplier debit/credit adjustment notes are financial/accounting documents; they do not by themselves prove goods were returned, dispatched back, received by supplier or removed from the correct inventory batch.

This is a workflow-completeness finding, not a claim that every supplier return is unsupported in every legacy or external workflow. Inspect remaining app routes and external accounting processes before implementation.

## 2. Existing controls observed

### Procurement and inventory receipt
- PO dispatch locks the PO, revalidates supplier-organisation membership and prevents dispatch above ordered quantities.
- Store receipt checks the destination store belongs to the buyer organisation, revalidates inventory adjustment permission and prevents receipt above dispatched quantities.
- Accepted receipt quantities are linked to GRN items and inventory batches; expiry and damaged quantities are represented separately.
- Purchase invoice GRN conversion requires explicit human review/approval, validates active assortment SKUs, requires batch numbers, rejects expired stock from saleable inventory and verifies invoice/GRN totals.
- Duplicate invoice-to-stock posting is guarded; invoice already linked to PO dispatch is directed through the PO/GRN flow to prevent duplicate stock.

### Supplier invoice and financial ledger
- Supplier invoice payments require owner/admin financial role, reviewed invoice reconciliation status, payment ledger consistency and a balance check after pending/accepted adjustments.
- UPI/bank transfer references are required and duplicate references are checked for the retailer-supplier account.
- Payment retries are idempotent and invoice-scoped; payment reversals are separately recorded with reason, idempotency key and remaining unreversed amount guard.
- Payments are locked while an invoice has an open dispute or pending credit note.
- Supplier statement reconciliation accepts bounded statement rows and records match/variance/missing/multiple-match outcomes; this is a statement comparison process, not proof of physical return or inventory disposition.

### Adjustment notes
- Existing supplier credit/debit notes include SKU lines, reservation and acceptance controls, invoice balance constraints and private document attachment controls.
- An accepted credit note may reduce supplier invoice exposure. It must not automatically increase or decrease saleable store inventory without a separately authorised physical stock movement.

## 3. Missing physical-return workflow to verify/implement

No dedicated supplier-return case, supplier-return dispatch, supplier acknowledgement/receipt, returned-quantity ledger, batch depletion linkage or supplier-return reconciliation workflow was identified in the inspected migration names and targeted SQL paths.

Required capabilities:
1. Create supplier return against original GRN/PO/GRN item and specific inventory batch.
2. Validate returned quantity against batch remaining quantity and unreserved saleable quantity; account for already sold, reserved, expired, damaged or quarantined units.
3. Require reason and supplier-return eligibility (wrong goods, damaged on receipt, expiry/quality, excess supply, recall).
4. Record physical inspection, return packaging, dispatch handover and carrier/reference details.
5. Record supplier acknowledgement/receipt and accepted/rejected/short quantity.
6. Link supplier-issued credit note or debit adjustment to the physical return without treating either as a substitute for the other.
7. Reconcile supplier credit expected vs credit note issued vs credit applied/refunded vs invoice balance.
8. Preserve batch provenance and inventory movements; prevent double reduction when both dispatch and supplier acknowledgement are recorded.
9. Handle rejected supplier returns by reintroducing stock only after a fresh inspection/disposition decision, never by simply reversing the original movement.
10. Expose return status, documents and reconciliation in supplier/retailer UI, reports and statement reconciliation.

## 4. Recommended target lifecycle

1. **Return proposal:** retailer selects original GRN line/batch and quantity, reason, evidence and requested financial remedy.
2. **Eligibility check:** server locks the batch and relevant stock rows; computes unreserved, unexpired and physically available quantity; blocks quantity already sold, reserved, returned or otherwise disposed.
3. **Inspection/approval:** authorised stock manager/owner approves, partially approves or rejects with reason. Quality/expiry returns may go to quarantine first.
4. **Dispatch:** record exact quantity leaving the store, dispatch date, carrier/hand-over reference and evidence. Stock reduction is posted once at physical handover, not at proposal creation.
5. **Supplier acknowledgement:** record accepted, rejected and short quantities with supplier proof. Differences create a reconciliation exception, not an automatic stock reversal.
6. **Financial settlement:** supplier credit note/debit note is linked to the return and original invoice/GRN; apply credit only through the existing reviewed adjustment ledger. Supplier cash refund, if supported, needs a distinct settlement ledger entry.
7. **Closure:** case closes only when physical quantity and financial remedy are reconciled or a manager explicitly records an approved exception.

## 5. Data and ledger design principles

Illustrative objects, subject to schema inspection:
- `supplier_return_cases`: store, supplier organisation, source PO/GRN/invoice, reason, status, idempotency key and creator.
- `supplier_return_items`: source GRN item, inventory batch, SKU, proposed/approved/dispatched/acknowledged/rejected quantities, unit-cost/tax snapshot.
- `supplier_return_events`: append-only state changes with actor, timestamp, note and evidence.
- `supplier_return_inspections`: condition, reviewer, evidence and disposition.
- `supplier_return_dispatches`: handover, carrier/reference, dispatch timestamp and proof.
- `supplier_return_acknowledgements`: supplier accepted/rejected/short quantities and evidence.
- `supplier_return_financial_links`: links return quantities/value to accepted supplier adjustment note, invoice balance application or separately recorded supplier refund.

Use composite store/source foreign keys, explicit SECURITY DEFINER search paths, least-privilege grants, active membership revalidation, private evidence storage and append-only compensating records. Never overwrite the original GRN, supplier invoice, payment or inventory movement.

## 6. Reconciliation invariants

- Proposed ≤ approved ≤ dispatched; acknowledged accepted + rejected + short cannot exceed dispatched.
- A batch cannot be returned beyond remaining eligible physical quantity after reservations and prior dispositions.
- Inventory leaves saleable stock exactly once at physical handover; supplier acknowledgement does not post a second stock reduction.
- A rejected return is not automatically restocked; a controlled inspection and new disposition is required.
- Supplier credit amount cannot exceed approved return value and must reconcile to the original invoice, adjustment note and any existing payments.
- Supplier credit note and physical return are distinct records with traceable links.
- Supplier payment reversal is not a substitute for supplier refund/credit-note application.
- Same request key with changed actor, supplier, source batch, quantity or reason is rejected.
- Cash/payment reports count actual money transactions, not return item or credit-note allocation rows.
- Every cross-reference is restricted to the same retailer organisation, supplier trading pair, store and source procurement document.

## 7. Required tests

- Return request against valid PO/GRN/batch; invalid or cross-store source rejected.
- Quantity greater than eligible remaining stock rejected under concurrency.
- Stock already reserved/sold/expired/quarantined cannot be returned as saleable stock.
- Partial approval, partial dispatch, supplier short receipt and supplier rejection reconcile.
- Physical dispatch reduces saleable stock exactly once; retries do not duplicate movement.
- Supplier acknowledgement creates no duplicate stock movement.
- Credit note links to correct invoice/return and is capped by approved value and outstanding balance.
- Payment reversal and supplier credit application cannot double-credit the same amount.
- Rejected return stock requires fresh inspection before any inward/restock.
- Statement reconciliation identifies linked credit notes and outstanding return exceptions without treating unmatched amounts as settled.
- Cross-tenant RLS, role gates, evidence storage and idempotency tests pass.
- Reports and exports show physical return, accepted supplier credit, applied credit and remaining variance separately.

## 8. Next implementation order

1. Confirm whether suppliers currently accept physical returns through an external process and which source documents Lokli must capture.
2. Approve return eligibility, ownership of dispatch cost, supplier acknowledgement requirements and accounting treatment for GST credit notes.
3. Map existing adjustment-note schema to return-case linkage; do not duplicate the supplier credit/debit ledger.
4. Design a separate stock-return ledger with batch-level provenance and one-time physical handover posting.
5. Implement in an isolated branch with pgTAP and reconciliation tests.
6. Validate with staging supplier/retailer roles and sample PO → GRN → partial sale/reservation → return → supplier acknowledgement → credit note → statement reconciliation.
7. Request approval before staging/production migrations or deployments.

## 9. Explicitly not done

No supplier return, inventory movement, credit note, invoice payment, payment reversal, schema change, live query mutation, deployment or merge was performed. This document is audit/design only.
