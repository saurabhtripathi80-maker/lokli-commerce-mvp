# Inventory Batch Integrity Correction — Design and Verification

Date: 2026-12-12
Status: Design / acceptance criteria only. No live database changes.

## Scope

Correct the existing inventory workflow. This is not a new product module.

The change must preserve:
- Manual batch inward through `record_lokli_inventory_batch_inward` and `record_lokli_inventory_batch_inward_with_cost`.
- Supplier purchase-order GRN, where accepted quantities are represented by one or more `inventory_batches` rows linked to the GRN item and the movement references the receipt.
- Approved purchase-invoice GRN, where a batch is created before the generic inward movement and `source_movement_id` is linked afterwards.
- Existing sale / fulfilment FIFO batch consumption and expiry checks.

## Confirmed live implementation findings

1. `public.record_lokli_inventory_movement` is SECURITY DEFINER and executable by authenticated users. It permits `inward`, `return`, and `adjustment` as on-hand increasing movement types (adjustment accepts either sign).
2. Generic `return` is currently a positive on-hand delta. The return-intake guard proposed in PR #19 is not present in the live trigger set.
3. Manual inward RPCs create a batch first and then call generic inward. Purchase-order GRN creates batches first and calls generic inward with reference type `supplier_grn` and the receipt ID. Purchase-invoice GRN creates a batch first and references that batch ID.
4. The live `private.consume_lokli_inventory_batches` trigger consumes batches FIFO for negative movements, but stores any unmatched remainder in `inventory_movements.batch_untracked_quantity` rather than rejecting the movement.
5. The live trigger writes `inventory_batch_consumptions` only for `sale` / `fulfilment`; negative `damage` / `adjustment` movements reduce batch remaining quantities without corresponding cost-consumption rows.
6. The historical migration snapshot on the integration branch is older than the live function definition. Do not use that file alone as a replacement for the live function.
7. A read-only aggregate check returned zero rows in `store_inventory` at inspection time. This is not a populated-data reconciliation test.

## Required correction contract

### Positive stock movements

- Generic `return` must remain rejected until the controlled return intake / inspection / disposition path is implemented and authorized.
- Positive `adjustment` must not increase saleable stock without explicit batch provenance and an auditable correction reason.
- Generic `inward` must validate that the referenced batch provenance exists, belongs to the same store and SKU, and covers the movement quantity.
- Validation must support the three existing receiving paths:
  - `manual_batch_inward`: reference is the pre-created batch ID.
  - `purchase_invoice_grn_batch`: reference is the pre-created batch ID.
  - `supplier_grn`: reference is the receipt ID; accepted lot batches are linked to the receipt's GRN item(s), and their summed quantity must equal the accepted inward quantity for the relevant SKU and receipt.
- Preserve the post-insert update of `inventory_batches.source_movement_id` where used. Do not require that link to be populated before the movement insert.
- Reject cross-store, cross-SKU, missing, duplicate, expired/invalid, or quantity-mismatched provenance as applicable.
- All checks and balance/movement/batch writes must be one transaction; a failed validation must leave no partial balance update.

### Negative stock movements

- For batch-tracked movements, consume no more than eligible batch remaining quantity.
- If batch coverage is insufficient, reject the movement and roll back the aggregate balance update; do not silently accept an untracked remainder.
- Preserve expiry eligibility rules for sale, fulfilment and expiry write-off.
- For damage and negative adjustment, write batch consumption/cost records with the same batch identity and quantity provenance as required by the accounting model.
- Do not invent a cost when `unit_cost_paise` is null. Preserve an explicit unknown-cost state.
- Negative adjustment must have a reason/reference and must respect reserved-stock protection.
- Any cost-variance / write-off treatment must be auditable and must not be conflated with customer refunds or sales COGS.

## Regression acceptance tests

1. Manual batch inward succeeds; exactly one matching movement and batch provenance is retained.
2. Manual batch inward rolls back batch creation and aggregate balance when movement validation fails.
3. Purchase-order GRN with multiple lots succeeds only when lot quantities sum exactly to accepted quantity.
4. Purchase-order GRN rejects mismatched lot totals and cross-store / cross-SKU provenance.
5. Approved purchase-invoice GRN succeeds and can link `source_movement_id` after movement insertion.
6. Generic inward without a valid pre-created batch is rejected.
7. Generic return is rejected for authenticated callers, with no balance or movement persisted.
8. Positive adjustment without explicit valid provenance is rejected.
9. Positive adjustment with supported provenance follows the approved audited path only.
10. Negative damage/adjustment with adequate batches consumes exact quantities and writes matching batch-cost consumption records.
11. Negative damage/adjustment exceeding eligible batch quantity is rejected; aggregate on-hand, batch remaining quantities, movement rows and consumption rows all roll back.
12. Fractional quantities to three decimal places reconcile exactly; quantities with unsupported precision are rejected.
13. Concurrent movements serialize on the store/SKU inventory lock and cannot over-consume batches.
14. Store permission, organization suspension, store suspension and tenant isolation are enforced.
15. Existing sale/fulfilment FIFO, expiry, reservation and release regression tests continue to pass.

## Deployment gate

- This design is not an executable migration.
- Live migration lineage remains unresolved; the exact historical SQL applied to production cannot be inferred from current migration filenames.
- Implement against a reviewed source branch, run isolated Supabase migration/security tests and app checks, then stage against a disposable/staging database with representative GRN, manual inward, sale, damage and adjustment data.
- Do not apply to the live database until lineage is reconciled and the user explicitly approves the migration.


## Additional live-schema constraints confirmed (2026-12-12 follow-up)

8. `inventory_batch_consumptions` has a unique key on `(movement_id, batch_id)`, positive quantity check, nullable non-negative unit cost and total cost, and foreign keys to movement, batch, store and SKU. It can represent damage/adjustment batch depletion without a new table, while the movement type remains available by joining to `inventory_movements`. A null batch unit cost must remain null in both cost columns.
9. `inventory_batches.source_movement_id` has a unique partial index. Therefore one movement cannot be linked as the source for multiple batches. The receiving design must preserve one source movement per batch, or explicitly revise the relationship only after proving all existing callers and data constraints. Do not assume a single supplier GRN movement can safely link multiple lots.
10. `purchase_goods_receipt_items` exposes `goods_receipt_id`, `sku_id`, `quantity_received`, `quantity_accepted`, and `quantity_damaged`. The supplier GRN provenance validator should compare the movement quantity to accepted quantity for the matching receipt/SKU and reconcile the pre-created batch row(s) to the accepted quantity. It must not use received quantity when damaged quantity has been excluded from saleable stock.
11. The generic movement function updates aggregate stock before inserting the movement row. A rejecting BEFORE/AFTER trigger exception will roll back the whole function transaction, including that aggregate update; regression tests must assert this explicitly.

## Implementation sequencing update

- First implement and test the narrow negative-movement correction: reject a non-zero unmatched batch remainder; write batch consumption records for damage and negative adjustment; preserve null costs; test transactional rollback and existing expiry exceptions.
- In a separate reviewed migration within the same inventory correction PR, implement positive movement provenance validation. This must explicitly account for the unique `source_movement_id` index and all GRN/manual-inward call sites before it is considered safe.
- Positive adjustment must be rejected at the database ledger boundary until a reviewed batch-backed adjustment path is defined. UI hiding alone is not an authorization boundary.
- Do not claim the correction is complete while either migration/test group is missing.


## Newly confirmed supplier-GRN multi-lot conflict (2026-12-12)

12. The live supplier PO receiving RPC explicitly accepts multiple lot rows for one accepted SKU quantity and creates one `inventory_batches` row per lot. It then records one `supplier_grn` inward movement for the combined accepted quantity. The live AFTER INSERT trigger `private.link_lokli_grn_batches_to_source_movement()` updates `source_movement_id = new.id` on every matching unlinked batch for that receipt/SKU. Because `inventory_batches_source_movement_uidx` is unique, a receipt line with more than one lot for the same SKU can attempt to assign the same movement ID to multiple batches and fail. This is a concrete compatibility defect in the current supplier-GRN multi-lot path, not merely a future design concern.
13. The authoritative batch-to-receipt relation already exists through `inventory_batches.goods_receipt_item_id` -> `purchase_goods_receipt_items.id` -> `goods_receipt_id`, with store/SKU and accepted quantity on the receipt item. The unique `source_movement_id` is therefore unsuitable as a one-to-many GRN provenance link. A safe correction must preserve the receipt-item relation and avoid assigning one combined movement ID to multiple lot batches. Before changing the trigger, complete a repository and database dependency check for readers of `source_movement_id`; the bounded GitHub code search returned no matches and is not sufficient to prove there are no callers.
14. The live generic movement RPC was re-read: it locks the aggregate `store_inventory` row, updates aggregate on-hand, then inserts the ledger movement in the same transaction. This confirms a rejecting ledger trigger can roll back the aggregate change. The function currently still permits positive `adjustment` and generic `return`; those remain release blockers.

## Newly confirmed sequencing gate

- Resolve the supplier-GRN multi-lot / unique source movement conflict before implementing generic inward provenance validation. Do not ship a trigger change until all SQL and application readers of `source_movement_id` are inventoried.
- The supplier-GRN RPC can accept multiple lots per receipt item; any test suite must include at least two lots for the same SKU and verify both lot rows remain linked to the same receipt item while no unique source-movement collision occurs.


## Scope reconciliation against existing PR #18 (2026-12-12)

15. PR #18 already implements the generic inward provenance gate, rejects positive generic physical-count adjustments, and carries supplier GRN multi-lot support. PR #19 explicitly includes that work, adds the dedicated batch-backed positive physical-count adjustment path/UI, and blocks generic return movements. Therefore the next implementation must NOT duplicate those controls or create a second positive-adjustment/inward feature. The remaining work is to verify their behaviour against the live supplier-GRN trigger/index semantics, correct any multi-lot conflict without weakening the provenance guard, and close the negative batch-consumption gaps (untracked negative remainder and missing damage/adjustment consumption ledger rows).
16. Exact-head CI run `48805434372` for PR #19 code head `a6ef996a966617da482be37a16c5a190cca994f1` completed successfully (application/build and isolated Supabase migration/security tests). The later documentation-only commit `463716863f9bfb407f9e50fd0727e5000b53a113` has no workflow run recorded. This does not alter the code-head CI result, but the latest branch head itself is not CI-verified by that run.

## Corrected next steps

- Do not reimplement generic inward provenance or positive adjustment protections already present in PR #18/#19.
- First reconcile the exact PR #18/#19 migration implementation with the live GRN linker and unique source-movement index. Specifically test multiple lots for one SKU in a single GRN.
- Then implement only the remaining negative-movement batch-consumption corrections, with isolated regression tests for full coverage, null cost, damage/negative adjustment ledger entries, expired-batch eligibility, rollback and concurrent movements.


## Live database dependency trace — supplier GRN linker (2026-12-12)

17. Re-ran a read-only live catalog trace of all ordinary PostgreSQL function definitions containing `source_movement_id`. The only four functions found are:
   - `private.link_lokli_grn_batches_to_source_movement()` — supplier GRN trigger writer.
   - `record_lokli_inventory_batch_inward(...)` — manual batch inward writes the movement ID to its single batch.
   - `record_lokli_inventory_batch_inward_with_cost(...)` — same single-batch pattern.
   - `convert_lokli_purchase_invoice_to_grn(...)` — creates one batch per invoice line and links that batch to its own movement.
18. Read-only `pg_views` scan found no view definition referencing `source_movement_id`. The live unique partial index is `inventory_batches_source_movement_uidx` on `source_movement_id` where non-null.
19. Live supplier linker definition updates **all** unlinked batches whose `goods_receipt_item_id` belongs to the matching receipt and SKU, setting each `source_movement_id = new.id`. A supplier receipt with two or more lots for the same SKU therefore attempts to assign one movement UUID to multiple rows and conflicts with the unique index. This is a confirmed schema/trigger incompatibility, not merely a hypothetical concern.
20. Safe correction direction: retain `goods_receipt_item_id` as the one-to-many authoritative provenance from each batch to its receipt item, and do not stamp the same aggregate supplier-GRN movement ID onto multiple batches. Before changing the trigger, inspect the exact PR #18/#19 migration implementation and repository/client consumers of the field on the candidate branch; keep the one-batch-to-one-movement linkage used by manual inward and purchase-invoice GRN unchanged. Add regression cases for (a) one lot/SKU, (b) multiple lots/same SKU, (c) multiple SKUs, (d) repeated GRN idempotency, and (e) rollback on rejected provenance.
21. Live `private.consume_lokli_inventory_batches()` was also re-read. It FIFO-locks eligible batches and decrements `remaining_quantity`, but records `inventory_batch_consumptions` only for sale/fulfilment. Damage and negative adjustment deplete batches without consumption-ledger rows; any unfulfilled negative remainder is persisted to `inventory_movements.batch_untracked_quantity` rather than rejected. This is the next independent accounting-integrity correction after GRN linkage.
22. No live data or schema was changed. These are read-only observations against the current `lokli-dev` catalog; repository migrations may differ from live definitions and must not be replayed until migration lineage is reconciled.


## Application read-path compatibility discovered (2026-12-12)

23. Inspected `SupabaseRetailerInventory.tsx` on both the PR #18 inward branch and PR #19 positive-adjustment branch. Its reconciliation UI currently defines a batch as "linked to inward movement" only when `source_movement_id IS NOT NULL`; it calculates `unlinkedBatches` and displays "Active batches linked to inward movement" and "Active batches missing movement link" from that field alone.
24. Therefore simply leaving supplier-GRN `source_movement_id` null would fix the unique-index collision but falsely classify valid supplier-received lots as unlinked in the retailer reconciliation UI. The UI must recognise the existing receipt-item provenance (`goods_receipt_item_id`) as a valid source link for supplier GRN lots, while preserving the single-movement link for manual inward and purchase-invoice GRN. Also inspect whether `purchase_invoice_grn_item_id` should be included in the UI's provenance test so every supported batch origin is represented explicitly.
25. This is now a two-part correction: (a) supplier GRN trigger must not assign one movement ID to multiple batch rows; (b) inventory UI reconciliation must treat receipt-item provenance as a valid one-to-many source relation and clearly distinguish "receipt-linked" from "movement-linked" if the current metric label remains. Add a regression test covering UI classification of two lots with the same GRN movement and separate goods-receipt-item IDs. Do not weaken the database unique index.


## Negative-consumption ledger and expiry edge cases — live read-only audit (2026-12-12)

26. `inventory_batch_consumptions` supports positive quantity rows with unique `(movement_id,batch_id)`, nullable unit/total cost (both must be null together), and restrictive batch/store/SKU FKs. This can represent FIFO depletion for damage, expiry and negative adjustment without introducing a new table; unknown acquisition cost can remain null.
27. Live `get_lokli_store_profitability_report(...)` joins consumption rows only for movements of type sale/fulfilment tied to completed POS sales. Therefore adding non-sale consumption rows will not, by itself, inflate sale COGS in that report. Separate shrinkage/expiry expense reporting remains a distinct reporting requirement and is not to be invented in this correction.
28. Current consumer writes `inventory_batch_consumptions` only for sale/fulfilment. It decrements batches for damage, expiry and adjustment but writes no consumption rows for those movement types. It also stores any negative remainder in `inventory_movements.batch_untracked_quantity` and allows the movement to commit.
29. Special branch `reference_type = 'batch_expiry_writeoff'` currently sets `batch_untracked_quantity=0` and returns before selecting/decrementing any batch. The live function catalog scan found no other database function definition referencing that literal. Its actual app caller(s) and intended batch pre-decrement contract must be located before changing this branch; do not assume it is safe to remove.
30. Negative-consumption correction must not blindly reject all untracked remainders: legacy opening stock may have no batch records. The policy decision is whether sale/fulfilment must fail closed when batch tracking is expected, while damage/expiry/adjustment may explicitly record a legacy/untracked remainder. For tracked batch stock, consumption must be complete and auditable. Tests must distinguish fully tracked stock from legacy untracked stock and preserve reservation/expiry protections.


## Negative-movement policy clarification — UI and live-data check (2026-12-12)

31. Inspected the current PR #19 SupabaseRetailerInventory.tsx movement submit path. Manual inward uses the batch-backed RPC; positive adjustment uses the dedicated batch-backed adjustment RPC; negative adjustment, damage and expiry still call the generic movement RPC. The UI does not reference the special batch_expiry_writeoff reference type, and it does not call the batch-consumption ledger directly.
32. A bounded scan of this component found no batch_expiry_writeoff caller. The live PostgreSQL function-definition scan also found no other database function containing that literal. This is not a complete repository-wide proof that no other client or scheduled job can call the generic RPC with that reference type.
33. The connected lokli-dev database currently reports zero rows in inventory_movements, zero rows in inventory_batches, and zero rows in inventory_batch_consumptions. Consequently there is no populated live dataset here with which to validate legacy unbatched stock, partial batch coverage, damage write-offs or cost reconciliation. Zero rows is not a passing inventory reconciliation; it means the test data needed for verification is absent.
34. Do not implement a blanket v_remaining > 0 rejection until the legacy-stock contract is resolved. Existing stores may have aggregate on-hand stock without historical batch rows. A safe policy must distinguish (a) batch-tracked quantity that must be fully consumed and cost-recorded from (b) explicitly permitted legacy/unbatched quantity. The implementation must not silently treat missing batches as legacy stock if the aggregate/batch relationship is inconsistent.
35. Before changing the special batch_expiry_writeoff early-return branch, identify its callers across all app clients, scheduled jobs and RPC entry points. Preserve it only if its pre-decrement contract is proven; otherwise replace it with a separately tested, explicit write-off contract. The current evidence is insufficient to change it safely.
36. Required test fixtures must include both a legacy SKU with aggregate stock and no batches, and a batch-tracked SKU whose batch remaining total matches aggregate on-hand. Add a mixed SKU only after the legacy-vs-tracked rule is explicit. For every negative movement type, assert aggregate on-hand, batch remaining quantity, batch_untracked_quantity, and consumption rows after both success and rollback.
37. No migration, database data, trigger, or function was changed during this audit. The next implementation gate is to settle the legacy-stock policy and locate every caller of the special expiry-writeoff reference before writing the executable migration.


## Expiry scheduler dependency trace — live read-only verification (2026-12-12)

38. Confirmed that the `cron` extension is installed and inspected all active `cron.job` entries. The inventory expiry job is `private.generate_lokli_inventory_expiry_alerts()` scheduled daily at 02:30 UTC; the function inserts alert snapshots from batches with remaining quantity and does not issue inventory movements or reduce stock. Other active jobs are group-buy campaign closure and monthly report-pack generation.
39. Re-read the live expiry alert function: it selects positive-remaining batches whose expiry is today/past or in the 7/15/30-day windows, then inserts idempotent alert rows using `ON CONFLICT (batch_id, alert_code, alert_date) DO NOTHING`. This is an alert-generation job, not a batch write-off job.
40. The live catalog function scan found no additional routine definition referencing the literal `batch_expiry_writeoff`; the inventory UI movement submit path also has no such reference. The generic batch-consumption trigger still contains the special early-return behavior. Because repository-wide client/scheduler references are not fully proven, this evidence narrows but does not close the caller audit.
41. The active expiry scheduler does not explain or invoke the special write-off branch. Do not change the branch or scheduler as part of the negative-consumption migration without a complete caller inventory and an explicit test for the intended write-off semantics.
42. No cron job, database function, trigger, or data was changed. All checks in this section were read-only against lokli-dev.


## Legacy / untracked stock policy — cutover decision (2026-12-12)

43. Re-ran the live read-only inventory census on `lokli-dev`: `store_inventory` has 0 rows (0 non-zero balances), `inventory_batches` 0 rows, `inventory_movements` 0 rows, `inventory_batch_consumptions` 0 rows, and 0 movements with a positive `batch_untracked_quantity`. This proves there is no existing stock in this development project to grandfather; it does not prove that another environment or future import has no legacy stock.
44. The live `store_inventory` table has no opening-balance/cutover marker. Therefore `on_hand_quantity - SUM(inventory_batches.remaining_quantity)` is only a discrepancy calculation; it cannot reliably distinguish legitimate legacy stock from missing batch records, bad inward postings, or prior batch-consumption defects. Do not automatically classify that difference as legacy stock or permit it to be consumed.
45. Recommended cutover contract for any populated environment: reconcile each store/SKU aggregate against batch totals and movement history before enabling strict batch coverage. Any approved opening quantity must be represented by an explicitly identified opening-balance batch with unknown unit cost preserved as NULL where cost evidence is absent, a documented source/cutover reference, and an independently reviewed reconciliation. Do not fabricate expiry dates, supplier lots, or costs. Do not create an opening-balance batch or modify aggregate stock automatically from this design note.
46. After that cutover is approved and verified, the negative movement trigger can fail closed when eligible batch coverage is short. Until then, a blanket strict-rejection migration against a populated environment could strand legitimate pre-batch stock; silently allowing the remainder could hide integrity defects. This is a deployment/cutover gate, not a reason to weaken batch accounting.
47. The live database does not contain `public.record_lokli_inventory_batch_adjustment(...)`; that RPC exists only in the unmerged PR #19 migration at this point. Its absence from live is expected and confirms PR #19 has not been applied. No application of that migration is authorized by this audit.
48. Required regression fixtures are now explicit: (a) clean batch-tracked SKU with exact coverage; (b) legacy opening quantity represented by a reviewed opening batch with NULL cost; (c) aggregate stock with no batch and no approved cutover marker must not be silently accepted as legacy; (d) mixed/short batch coverage must fail after cutover; (e) expired-batch eligibility must remain movement-type-specific. Verify aggregate balance, batch remaining, untracked remainder and consumption rows after both success and rollback.
49. No schema, data, RPC, trigger, scheduled job, or UI code was changed. This section records the cutover policy and test contract only.


## Live trigger and consumption contract re-check — 2026-12-12

50. Re-read the exact live definitions of `private.consume_lokli_inventory_batches()`, `private.guard_lokli_expired_batch_stock()`, and all non-internal triggers on `public.inventory_movements`. The consumer is an AFTER INSERT row trigger; the expiry guard is a BEFORE INSERT row trigger; the supplier-GRN linker is a separate AFTER INSERT row trigger. All three trigger functions are SECURITY DEFINER with an empty search_path.
51. The consumer selects and row-locks batches in expiry/created_at/id order. Sale/fulfilment consume non-expired batches; expiry consumes batches expired as of the India-local date; damage/adjustment currently consume any remaining batch. It inserts `inventory_batch_consumptions` only for sale/fulfilment. It writes the residual quantity to `inventory_movements.batch_untracked_quantity` for all ordinary negative movements, then returns successfully even when the residual is positive.
52. The expiry guard separately limits expiry write-off to expired batch quantity and protects sale/fulfilment/reservation against expired stock. The special `batch_expiry_writeoff` branch in the consumer bypasses normal batch selection and writes zero untracked quantity; its caller contract remains unresolved and must not be changed as part of this correction.
53. The current PR #19 negative-consumption change is therefore not complete: merely adding damage/adjustment consumption rows is insufficient. It must also make the tracked/untracked quantity policy explicit, avoid consuming the same physical quantity twice, and ensure the aggregate, batch balances, movement row and consumption ledger all roll back together when a movement is rejected.
54. The connected `lokli-dev` inventory census remains empty. No live test can prove populated-store reconciliation or grandfather legacy inventory. The deployment gate remains: populated environments need an approved, evidenced opening-balance batch cutover before strict batch coverage is enabled. The development project has no existing rows to grandfather.
55. The live schema has a unique `(movement_id,batch_id)` key on consumption rows, nullable unit and total costs, and restrictive batch/store/SKU foreign keys. Keep unknown costs NULL in both cost fields; do not synthesize a zero or estimated acquisition cost. The current profitability report only joins sale/fulfilment consumption rows, so non-sale consumption entries must not be counted as sales COGS.
56. Runtime acceptance tests must prove: full damage consumption creates exact batch-consumption rows; full negative adjustment does the same; expiry consumes only expired lots; insufficient tracked coverage rejects and rolls back every affected table; unknown costs remain NULL; concurrent movements cannot over-consume; reservation and sale expiry protections remain intact; and the special expiry-writeoff branch remains unchanged until its callers are proven.
57. No live schema, data, function, trigger, UI, or cron job was changed. This re-check was read-only. The next executable migration must be generated and tested in a disposable database using the exact current function body as its starting point, not a stale migration snapshot. It must not be applied to lokli-dev or production without explicit approval and migration-lineage clearance.


## Negative batch-consumption implementation candidate — 2026-12-12

58. Added migration candidate `supabase/migrations/20261212160000_record_negative_inventory_batch_consumption.sql`. It starts from the exact live `private.consume_lokli_inventory_batches()` body re-read from lokli-dev, preserving its SECURITY DEFINER / empty-search_path posture, FIFO ordering, sale/fulfilment non-expired eligibility, expiry-only expired-batch eligibility, damage/adjustment eligibility, and the special `batch_expiry_writeoff` branch.
59. The candidate now writes `inventory_batch_consumptions` for each consumed batch for all ordinary negative physical-stock movement types (sale, fulfilment, damage, expiry and negative adjustment). It preserves NULL unit cost and NULL total cost when acquisition cost is unknown. It raises SQLSTATE 23514 if eligible batches cannot cover the full negative movement; because this is an AFTER INSERT trigger, the exception is intended to roll back the movement row, aggregate balance update, batch decrements and consumption rows in the caller's transaction.
60. Added `supabase/tests/negative_inventory_batch_consumption_contract.test.sql` with eight pgTAP structural contract assertions for SECURITY DEFINER, empty search_path, consumption-ledger writes, NULL cost, fail-closed coverage, zero successful untracked remainder, preservation of the special expiry branch, and deterministic FIFO ordering.
61. Important test limitation: these eight checks inspect the installed function definition. They are not runtime fixture tests and do not yet prove rollback, cost values, expiry selection, reservations, or concurrent movement behaviour. Those runtime tests remain mandatory before merge/staging acceptance.
62. This candidate adopts the explicit cutover rule already documented: any populated environment must first reconcile and represent approved opening stock as reviewed opening-balance batches; no aggregate-minus-batches inference is permitted. The connected lokli-dev project currently has no stock rows, but this does not establish the state of any other environment.
63. The new migration and test files are committed on the existing PR #19 branch. Commit: `acd22d316f5800ad18e65e019da1aedd7bebdc95`. No push or pull_request workflow run was returned for this commit at the time of verification. The candidate is therefore not CI-verified, not runtime-tested, not merged, and not applied to any database.
64. No live schema, data, trigger, function, UI, cron job or deployment was changed. Do not merge or apply until isolated migration replay, runtime tests, full expiry-writeoff caller audit, and populated-environment cutover review are complete.
