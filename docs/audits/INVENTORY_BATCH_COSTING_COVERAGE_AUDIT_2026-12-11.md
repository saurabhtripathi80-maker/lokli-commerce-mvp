# Lokli inventory batch costing coverage audit — 11 Dec 2026

## Scope
Read-only source trace of purchase-invoice GRN line arithmetic, inventory batch cost snapshots, FIFO batch consumption, and the inspected reporting surface. No live database rows, schema, stock, financial ledgers, deployments or settings were changed.

## Confirmed behavior

### Purchase invoice intake and GRN
- Reviewed invoice lines calculate taxable amount from billed quantity × unit rate (in paise), rounded to the nearest paise.
- GST is calculated on that taxable amount. The approved invoice grand total reconciles line taxable amounts, GST/cess, other charges, discounts and round-off within ₹0.01.
- GRN inventory quantity is billed quantity + free quantity.
- The GRN item stores billed quantity, free quantity, unit rate, taxable amount, GST/cess amounts and line total separately.
- GST and cess are not included in the batch-cost trigger's purchase-invoice cost numerator; the trigger uses taxable amount only.

### Batch unit-cost snapshot
Migration `20261208154000_fifo_batch_cost_and_profitability_report.sql` sets purchase-invoice batch unit cost to:

`round(taxable_amount_paise / (quantity + free_quantity))`

This correctly spreads the invoice line's taxable purchase cost across paid and free units. It avoids assigning zero cost to free units or overstating the average unit cost by dividing only by billed quantity.

For PO-backed GRN batches, the same trigger snapshots the PO item's `unit_price_paise`. Manual batch inward accepts an optional operator-supplied unit cost; when omitted, cost remains NULL.

### FIFO consumption
- Negative sale/fulfilment movements consume batches in expiry-date order, then creation time and ID.
- Sale/fulfilment consumption rows snapshot batch unit cost and extended cost.
- The trigger does not create cost-consumption rows for damage, adjustment or expiry movements.
- Uncosted batches can be consumed; their consumption cost remains NULL rather than fabricated.

## Findings / limitations

### COST-01 — landed-cost allocation policy is not defined (design gap)
The purchase-invoice batch-cost trigger uses line taxable amount only. It does not allocate invoice-level freight/other charges or discounts to stock lines. This may be appropriate for a simple purchase-price metric, but it is not necessarily landed inventory cost or accounting COGS. The correct treatment depends on the retailer's accounting policy, recoverability of taxes/cess, freight treatment and discount allocation.

**Recommendation:** obtain accounting-owner approval for a documented cost basis before changing the calculation. If landed cost is required, design deterministic proportional allocation of eligible invoice-level charges/discounts to GRN lines and persist the allocation basis for auditability. Do not silently add GST/cess or freight into cost.

### COST-02 — PO-backed batch cost does not yet evidence free-quantity or invoice-variance treatment
PO-backed GRN batch cost is sourced from PO item unit price. The inspected code does not establish whether the PO price is net of discounts, whether free quantity exists on that route, or whether supplier invoice variance is reconciled into the batch's final cost.

**Recommendation:** trace PO dispatch/GRN invoice matching and purchase-price variance policy with representative data before asserting parity with invoice-backed GRNs.

### COST-03 — manual inward can have unknown cost
Manual batch inward permits a NULL unit cost. Such batches can be consumed and yield NULL consumption cost. This is preferable to inventing a cost but means cost-based profitability may be incomplete.

**Recommendation:** label cost coverage explicitly in any future report (known-cost quantity/value vs unknown-cost quantity) and never treat NULL as zero.

### COST-04 — profitability RPC exists, but retailer UI did not load it (implementation defect)
A follow-up repository trace found `get_lokli_store_profitability_report` in migrations `20261208154100` and `20261208155300`, and a profitability panel in `SupabaseRetailerReports.tsx`. However, the component never called the RPC or populated its `profitability` state, so the panel remained hidden. This is being fixed separately in PR #39.

**Recommendation:** after the UI fix, validate the RPC output against representative POS sales, refunds, store-order fulfilment movements, partially costed batches and multi-SKU sale lines. Confirm the report's ex-GST and fully-costed-line methodology remains clear.

## Decision
No costing code change is proposed in this audit. The free-quantity allocation is internally coherent for taxable line cost. Landed cost, PO variance, manual-cost completeness and report coverage need accounting-owner decisions and end-to-end tests before implementation.

## Verification boundary
Source-level review only. No live data was sampled, no actual invoice examples were reconciled, and no GST/accounting compliance conclusion is made.


### COST-05 — FIFO gross-profit RPC does not net refunds
The profitability RPC aggregates completed POS sale lines and FIFO batch consumptions, but does not join `pos_payment_refunds` or subtract refunds from revenue. The refund workflow records financial refunds separately and leaves POS sale status completed. Therefore the displayed gross-profit estimate is a pre-refund sales margin, not net margin after refunds. It also does not model physical returned-goods restock/COGS reversal.

**Mitigation:** PR #39 adds a clear UI caveat that refunds are not deducted and directs users to the refund ledger separately. A future refund-aware profitability report requires a documented policy linking financial refund allocation to physical return/restock and COGS reversal; do not infer restocked inventory from a payment refund alone.
