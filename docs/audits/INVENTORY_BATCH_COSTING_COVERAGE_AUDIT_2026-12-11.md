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


### COST-06 — accepted supplier invoice price variance is not reflected in PO batch cost (confirmed reconciliation gap)
The PO receiving path creates GRN batches linked to `goods_receipt_item_id`. The batch-cost trigger in `20261208154000` snapshots `purchase_order_items.unit_price_paise` for these batches.

The separate supplier tax-invoice workflow stores actual invoice line `unit_rate_paise` and `taxable_amount_paise` against the exact dispatch item. Its submission function explicitly flags `price_or_taxable_value_differs_from_po` when actual invoice price differs from the PO item price. The retailer may then accept the invoice with variance.

However, the inspected batch-cost trigger and the later supplier-invoice review/payment migrations do not update or revalue the linked PO GRN inventory batches from the accepted supplier invoice line. Therefore, after an accepted price variance, FIFO consumption and profitability can continue using the PO snapshot rather than the accepted supplier invoice's actual taxable unit rate. This is a cost-valuation accuracy gap, not evidence that stock quantity or supplier payable is wrong.

**Recommendation:** design a separately auditable purchase-price variance adjustment. It must link supplier invoice line → exact dispatch item → GRN receipt item → batch; handle already-consumed and remaining quantity separately; preserve original cost snapshots and FIFO consumption history; define treatment of discounts, credit notes and free units; and expose unresolved variance in reports. Do not overwrite historical batch costs or recompute past COGS without an approved accounting policy and reconciliation.

### COST-07 — profitability aggregation is grouped at sale/SKU level
The latest profitability RPC groups sale lines by sale and SKU, then aggregates matching POS-sale or store-order-fulfilment batch consumption. This supports multiple same-SKU lines in one sale, but the repository has no evidenced end-to-end fixture proving that partial fulfilment, multiple movement rows, and cost variance are reconciled exactly once for every sale/SKU. Add database integration fixtures for direct POS and online-order billing before treating the report as production accounting output.

**Recommendation:** test one-to-one and split consumption cases with known and unknown cost batches, and assert consumed quantity never exceeds sold quantity in the report. Keep the current report labelled as an operational estimate, not a statutory accounting statement.


### COST-08 — partial COD invoices can reuse order-level fulfilment movements across multiple POS sales (confirmed source-level attribution defect)
The partial-invoice workflow creates one or more completed POS sales for a single COD store order. For each partial bill, it writes an inventory movement with `movement_type='fulfilment'`, `reference_type='store_order'`, and `reference_id=store_order.id`. The sale number is stored only in the free-text note (`Partial POS bill <sale_number> consumed reserved stock`). Multiple POS sales may therefore share the same store-order movement reference.

The current profitability RPC joins each completed POS sale to every fulfilment movement for its source store order and SKU. It does not bind the movement to the specific POS sale. Consequently, the same partial-invoice movement set can be aggregated once for each POS sale linked to that order, overstating known consumption quantity and cost and potentially understating or distorting gross profit. This follows directly from the current function definitions and partial-billing workflow; no retailer transaction rows were inspected and no live misstatement is asserted.

A second calculation weakness exists in the summary: when recorded known-cost quantity is greater than sold quantity, costed quantity is capped with `least(quantity, known_quantity)`, but `known_cost_paise` is included in full whenever `known_quantity >= quantity`. Thus excess movement cost can still be included in COGS despite the quantity cap.

**Recommended correction (implementation required):**
1. Bind each new partial-bill fulfilment movement to its exact POS sale (for example, a dedicated `reference_type='pos_sale'` and `reference_id=v_sale_id` pair); preserve store scope and movement type.
2. Preserve backward compatibility for existing movements by matching their immutable note's sale number to the corresponding `pos_sales.sale_number`, not by joining every movement on the shared store-order ID. Validate the legacy note convention before relying on it.
3. Make the profitability RPC aggregate consumption per exact sale + SKU. Treat consumption quantity greater than sold quantity as a reconciliation exception; do not silently include the full excess cost in gross profit. Expose over-consumed lines/units separately and exclude inconsistent lines from fully-costed gross profit until reconciled.
4. Add isolated database fixtures for: direct POS sale; one online COD invoice; two partial invoices for one order/SKU; one partial invoice with multiple SKUs; split FIFO consumption across multiple batches; known + unknown cost batches; over-consumption; and repeated calls/idempotent replay. Assert each movement contributes to exactly one sale, total matched consumption never exceeds sold quantity without an explicit exception, and no COGS is duplicated.
5. Add a regression fixture for legacy order-scoped movement notes and verify no cross-sale attribution.

**Verification boundary:** live catalog/function definitions were read only. No live POS, order, inventory, batch-consumption, payment or refund rows were queried or changed. No migration or deployment was applied. This is a confirmed code-path attribution risk, not a measured live financial loss.


### COST-08 implementation PR — #42 (draft, unmerged)
- Draft implementation PR: https://github.com/saurabhtripathi80-maker/lokli-commerce-mvp/pull/42
- Branch: `fix/partial-invoice-fifo-attribution-2026-12-11`; head `2c5aeef7c01f979624dc9248728c9fcba5692b88`.
- Migration `20261211170000_fix_partial_invoice_fifo_profitability_attribution.sql` uses guarded, transactional source-fragment replacement: it aborts unless each expected function fragment occurs exactly once. New partial invoice fulfilment movements point to the exact POS sale. Profitability matching maps legacy partial-bill notes to the matching sale and restricts older generic order-level movements to orders with a single completed sale.
- Over-consumed sale/SKU groups are excluded from trusted cost coverage and gross-profit totals; excess units and reconciliation-required line counts are returned separately.
- Added pgTAP source-contract assertions and a two-partial-invoice legacy-attribution fixture.
- CI status is pending/not yet evidenced. Vercel checks fail only due the known free daily deployment-rate limit; they are not database test results.
- No historical movement backfill, live migration, stock, payment/refund, deployment or production change.


#### COST-08 implementation follow-up — 11 Dec 2026
- PR #42 latest head `6dd3e6fd33082f9044c941acc2918f7d261d3d90`; added explicit regression assertions that over-consumed quantity contributes zero trusted COGS and is reported as excess units.
- Read-only preflight against the current dev function definitions confirmed each guarded source fragment exists at the expected location: partial RPC reference fragment count = 1; profitability movement predicate count = 1; summary and result-payload fragments both found. No function was replaced or invoked for mutation.
- GitHub Actions run has not appeared for this head. Vercel deployment checks remain blocked by the free daily rate limit and are not SQL test evidence.


#### COST-06 follow-up — exact lineage and safe variance-adjustment design (read-only verification)

The current development database catalog confirms the following source chain:

`purchase_supplier_invoice_items.dispatch_item_id`
→ `purchase_order_dispatch_items.id`
← `purchase_goods_receipt_items.dispatch_item_id`

`inventory_batches.goods_receipt_item_id`
→ `purchase_goods_receipt_items.id`

The supplier invoice line stores `invoiced_quantity`, `unit_rate_paise` and `taxable_amount_paise`. The receipt line stores received and accepted quantities. The PO-backed batch stores its receipt-item reference and a cost snapshot. The current batch-cost trigger reads `purchase_order_items.unit_price_paise` for this PO/GRN path. The supplier invoice submission path stores actual price/taxable amount on the exact dispatch item and records a `price_or_taxable_value_differs_from_po` reconciliation flag. The acceptance path changes invoice reconciliation status but does not revalue the linked batch.

Catalog constraints add an important implementation detail:
- Supplier invoice items are unique by (invoice_id, dispatch_item_id).
- Receipt items are unique by (goods_receipt_id, dispatch_item_id), not globally by dispatch item.
- A dispatch item can therefore have receipt rows in more than one GRN; the adjustment design must allocate only to eligible received/accepted quantities and must not assume a one-dispatch-item-to-one-batch relationship.
- A batch has a unique link to its purchase-invoice GRN item when that alternate intake path is used; the PO receiving path uses the goods-receipt-item link.

**Proposed calculation basis (not approved accounting policy):**
- Preserve the source invoice line's exact taxable amount and invoiced quantity. The implied actual taxable unit rate is derived from those source values with a documented paise-rounding rule; do not substitute GST-inclusive line total or invoice grand total.
- Calculate the variance against the original PO-cost basis for the same eligible quantity.
- Allocate the invoice-line variance across matching receipt-item/batch quantities using a deterministic, documented rule. Cap allocation at eligible accepted/received stock and leave unmatched quantity as an explicit unresolved variance; do not allocate it to another SKU or dispatch item.
- Free quantity treatment must be explicitly decided. The supplier tax-invoice line schema does not carry a free-quantity field, so the implementation must not silently spread billed taxable amount across free units or assume that all received quantity is chargeable.
- Invoice-level freight, discounts, other charges, cess and recoverable/non-recoverable tax treatment remain separate policy decisions (COST-01); this follow-up does not fold them into the unit rate.

**Consumed versus remaining quantity — required accounting separation:**
1. Preserve original batch cost and every existing FIFO consumption snapshot as immutable historical evidence.
2. For each matched batch, derive quantities already consumed from `inventory_batch_consumptions` and the remaining quantity from the batch. Reconcile the sum against the batch's received/accepted basis before posting any adjustment.
3. The portion relating to already-consumed units must be represented as a separate, traceable COGS purchase-price variance adjustment; it must not rewrite historical movement or consumption rows.
4. The portion relating to remaining stock may affect future FIFO unit cost only through an auditable batch cost-adjustment layer. Keep original unit cost, adjustment amount, effective quantity and resulting future cost distinguishable.
5. Preserve invoice-line → dispatch-item → receipt-item → batch lineage on every adjustment. Enforce store, SKU, invoice acceptance state, and exact source links at the database boundary. Make the adjustment idempotent and append-only; reject changed-payload retries.
6. If quantities do not reconcile, invoice is disputed/not accepted, a credit note or later adjustment supersedes the price, or source links are ambiguous, hold the variance as unresolved rather than guessing.

**Required regression scenarios before implementation:**
- Accepted invoice exactly matches PO price (zero variance).
- Higher and lower accepted invoice unit prices.
- One dispatch item received across multiple GRNs / receipt rows.
- Partial receipt where invoiced quantity exceeds currently accepted quantity.
- Partially consumed batch, fully consumed batch, and untouched remaining stock.
- Split FIFO consumption across multiple batches and multiple sale movements.
- Free quantity present on receipt but absent from supplier invoice line.
- Invoice discount/credit note after acceptance, including repeated/replayed adjustment requests.
- Store/SKU/dispatch mismatch, disputed invoice, ambiguous receipt mapping, and quantity reconciliation failure.
- Verify historical `inventory_batch_consumptions` rows are unchanged and that remaining-stock valuation and consumed-COGS variance reconcile to the total approved variance without double counting.

**Decision gate:** this is a design contract only. Accounting owner must approve (a) cost basis, (b) free-unit treatment, (c) consumed-versus-remaining variance posting, (d) credit-note/reversal treatment, and (e) freight/discount/tax allocation before schema or RPC implementation. No historical batch cost, FIFO consumption, stock quantity, COGS, supplier payable or invoice row is to be rewritten by an automated backfill.

**Verification boundary:** read-only catalog and function-definition inspection on the development Supabase project. No business transaction rows were selected or changed, no function was invoked for mutation, and no migration or deployment was applied.
