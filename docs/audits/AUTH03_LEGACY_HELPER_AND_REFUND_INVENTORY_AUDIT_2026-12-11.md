# AUTH-03 / Inventory Cross-Workflow Authorization and Refund Audit — 11 Dec 2026

## Scope
Read-only helper trace at integration candidate commit `0628e649a7d98c3e9b6dedeb5c4c1cbaf7a9bb28`. Reviewed legacy retailer/platform tRPC routes, `server/_core/retailerAccess.ts`, selected Drizzle helper functions in `server/db.ts`, and `server/loyalty.ts`.

This is a static source audit, not a live exploit test, production data inspection or full endpoint penetration test.

## Findings

### AUTH-03-A — legacy POS refund bypasses batch-backed return provenance
**Severity: High control gap / release blocker for unified inventory integrity.**

Route:
- `retailer.refundPosSale` first resolves legacy retailer scope and checks that the POS transaction belongs to that store using `assertRetailerPosTransactionAccess`.

Helper:
- `refundRetailerPosSale` loads the POS transaction and store.
- It validates each refund line against original sold quantity less `refundedQuantity`.
- It increments `posTransactionLines.refundedQuantity`.
- It directly increments `retailerInventoryBalances.availableQuantity` for the store/product.
- It inserts a completed `posRefunds` row and marks the commerce order refunded/cancelled with a payment event.

**Gap:** the inspected helper does not create an inventory batch, batch-backed inward movement, physical-return intake, inspection result, quarantine disposition, or return-origin lineage. It treats every accepted financial refund line as immediately sellable stock.

**Why this matters:** the newer batch-backed inward controls require stock increases to have traceable batch provenance. This older POS refund path is a separate stock-increase path and appears to bypass that invariant. It can also make stock available before physical goods are returned or inspected. This is a source-level control gap; no live transaction or exploit was tested.

**Required safe remediation:** do not simply delete the balance increment. First define whether this legacy POS refund is refund-only, refund-plus-physical-return, or an exchange. For returned goods, introduce a distinct physical receipt/inspection workflow, create a return-origin batch only for accepted sellable quantity, quarantine damaged/unknown goods, and update availability only through a ledger/batch posting that reconciles to the batch quantity. Refund authorization and stock disposition must be separate outcomes. Preserve idempotency and transaction atomicity across financial and inventory records.

### AUTH-03-B — retailer scope helper returns only one active membership
`requireRetailerScope(userId)` queries active retailer company/store memberships and applies `.limit(1)` without an explicit order or requested store selection. It returns a single company/store pair.

**Impact/question:** users with multiple active store memberships may be silently bound to whichever row the database returns. This may be acceptable only if product policy guarantees exactly one active legacy retailer membership per user. It is not a safe multi-store selection contract.

**Required check:** decide whether users may belong to multiple stores. If yes, require an explicit store selector and verify it against active membership on every request; if no, add a database uniqueness/constraint and tests proving one active mapping. Never accept a store ID without membership validation.

### AUTH-03-C — customer identity mapping also selects one store record
`requireCustomerRecord(userId)` joins `platformProfiles` to `retailCustomers` on customer user ID, filters role=customer and limits to one row. It does not accept a store selection.

**Impact/question:** a customer linked to records at multiple stores is bound to one unspecified row. This may be consistent with a single-store customer model, but that assumption is not established in the code contract.

**Required check:** define whether customer accounts are global Lokli identities or store-specific customer relationships. If global, make store/customer relationship selection explicit and ensure all orders, khata, loyalty and personal data are scoped to the selected store. If store-specific, enforce uniqueness and document it.

### AUTH-03-D — generic protected loyalty routes do perform helper-level customer checks
- `platform.customerLoyalty` calls `requireCustomerRecord(ctx.user.id)`, then loads loyalty by that customer record and store.
- `platform.redeemLoyalty` calls the same identity helper before redemption.
- `platform.configurePartnerRule` resolves retailer scope and checks that the beneficiary customer belongs to that store using `assertRetailCustomerAccess`.

These routes are not confirmed cross-tenant vulnerabilities from the middleware alone. Their single-membership ambiguity is covered by AUTH-03-B/C.

### DATA-03-E — loyalty admin summary does not bind the program to a specific issuer ID
`platform.loyaltySummary` accepts beneficiary type and ID, selects the first active program by issuer type only, then looks up the requested beneficiary's balance/history in that program. It does not accept or resolve a specific issuer/store ID.

**Impact:** where multiple active issuer programs exist for the same issuer type, the summary may inspect the wrong program and return empty or misleading points/history. Admin-only route limits who can invoke it, but does not fix result correctness.

**Required remediation:** require issuer type and issuer ID (or resolve a unique issuer from beneficiary relationship), verify the issuer/beneficiary relationship, and query program by exact issuer ID. Add multi-store fixtures proving deterministic selection.

## Positive controls observed
- POS refund route derives retailer scope from authenticated legacy user; browser does not supply store ID.
- POS transaction access is checked by joining transaction to session and matching the derived store ID.
- Purchase-order helpers scope listing and access by retailer company ID.
- Customer loyalty routes resolve a customer record from authenticated legacy user rather than accepting customer ID from browser.
- Partner-rule configuration checks the customer belongs to the derived retailer store.

These controls do not solve the separate Supabase-vs-legacy identity mismatch documented in AUTH-01.

## Required regression scenarios
1. POS transaction from Store B supplied by Store A user is rejected.
2. Same user with two active store memberships: explicit store selection works only for a verified membership, or uniqueness constraint prevents ambiguity.
3. Customer linked to two stores: store selection and loyalty history never mix store data.
4. Refund with no physical return does not increase sellable inventory.
5. Physical return received but not inspected remains unavailable.
6. Partial accepted return creates batch quantity equal only to accepted sellable quantity.
7. Damaged/expired/unknown returned goods remain quarantined and do not increase available stock.
8. Repeated refund/return request cannot duplicate financial refund or stock inward.
9. Multi-store active loyalty programs produce correct admin summary for each exact issuer.
10. Refund ledger, payment status, batch ledger, inventory balance and FIFO COGS reconcile after refund/return/exchange.

## Status and safety
**BLOCKED for unified inventory-integrity sign-off.** This audit identifies a concrete legacy POS stock-restoration path that must be reconciled with the newer batch/return model. Other membership and loyalty findings require product-contract decisions and tests.

Documentation only. No application code, SQL, schema, user data, financial records, inventory, credentials, live DB, deployment settings or paid services were changed.
