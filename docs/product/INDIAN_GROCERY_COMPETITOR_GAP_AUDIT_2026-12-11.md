# Lokli — Indian Grocery & Retail Competitor Gap Audit
**Research date:** 2026-12-11  
**Baseline code:** `integration/production-readiness-2026-12-10` at `0628e649a7d98c3e9b6dedeb5c4c1cbaf7a9bb28`  
**Purpose:** Convert public Indian retail/commerce competitor practices into a safe, evidence-backed Lokli implementation backlog. This is a product/architecture audit, not a claim about competitors' private technology.

## 1. Executive decision

Lokli should not try to become a smaller Blinkit/Zepto dark-store operator. Its defensible product is a **local-mart operating system plus nearby-store discovery and ordering**. It should combine:
1. ERP-grade stock, billing, purchase, customer credit and reconciliation.
2. A simple customer experience for discovery, availability, ordering, substitution and delivery.
3. Store-level operating controls and transparent customer communication.
4. Low-cost, retailer-controlled fulfilment with realistic delivery promises.

Do not add features just because a competitor markets them. Add a capability only when the local mart can operate it, its data model can support it, and the workflow can be tested end-to-end.

## 2. Competitor benchmark — public capabilities and lessons

| Competitor / reference | Publicly documented workflow or capability | What Lokli should learn | What Lokli should not copy blindly |
|---|---|---|---|
| MARG ERP / MargBooks | Retail billing, multi-rate/discount schemes, customer outstanding, loyalty, home delivery, reorder management, purchase import, barcode, GST/accounting, expiry and stock mismatch. Public product pages also describe sales returns/replacements and bill sharing over WhatsApp/SMS/email. | Kirana workflows must be fast and familiar: barcode/search billing, MRP/tax correctness, customer history, outstanding, returns, expiry, purchase and printable/shareable invoice. | Do not rebuild a full accounting suite or claim direct GST filing/e-invoice compliance until each integration is verified. |
| GOFRUGAL RetailEasy | Fast POS, barcode generation, PO/GIN/GRN three-way reconciliation, demand-based reorder, inventory forecasting, CRM/loyalty, role-based access, cash/shift management, procurement, supplier returns/credit notes, BI and multi-outlet replenishment. | Treat purchasing as a controlled chain: PO → goods receipt → supplier invoice → variance approval → payable. Keep stock and financial movements auditable. | Do not label a simple velocity-based reorder suggestion as AI forecasting. Do not assume multi-store features are needed for a one-store pilot. |
| ONDC | Seller enablement, catalogue/pricing/listing support, fulfilment models, direct fulfilment or shared warehousing, and clear seller responsibility for catalogue accuracy, inventory and order fulfilment. | Make onboarding assisted, catalogue quality measurable, and seller responsibility explicit. Design clean adapters if Lokli later participates in ONDC. | Do not add ONDC network integration before seller operations, catalogue accuracy, cancellation and fulfilment SLAs are stable. |
| Blinkit | Public market reporting describes emphasis on speed and broad assortment availability. | Show accurate availability, clear fulfilment state and useful substitutes. Customer trust is damaged by accepting unavailable items. | Do not promise 10-minute delivery or build a capital-intensive dark-store network before zone-level demand and retailer economics justify it. |
| Zepto | Public market reporting describes strong discount-led positioning and competition on speed, assortment and retention. | Measure repeat rate, basket size and contribution per order; offers must have a margin guardrail. | Do not subsidize orders with unbounded discounts or copy delivery-time claims. |
| Swiggy Instamart | Public reporting describes higher-value baskets and private-label expansion as differentiators. | Help marts build larger planned baskets, monthly lists, repeat orders and relevant local assortment. | Do not launch private labels or a broad non-grocery assortment before core grocery service quality. |
| BigBasket | Public reporting describes grocery depth and fresh produce as a differentiator. | Support pack/unit clarity, fresh-item availability, substitutions and quality/expiry controls. | Do not add fresh produce complexity without weighing, pricing, quality and return policies. |
| JioMart / Flipkart Minutes / Amazon Now | Public reporting describes promotions/discounts as customer-acquisition levers. | Use targeted, store-funded offers with clear eligibility and profitability reporting. | Avoid blanket discounting and opaque fee structures that erode small-mart margins. |

**Source caveat:** These are public product claims and market reporting, not a teardown of proprietary application code or a guarantee that every feature is enabled in every city/plan.

## 3. Current Lokli implementation evidence

The following is based on source inspection of the integration candidate, existing architecture documents, earlier security/financial audits and test inventory. “Present” means code or a documented contract exists; it does not mean the deployed production workflow has passed UAT.

### Retailer POS and billing
- `client/src/components/SupabasePosWorkspace.tsx`: catalogue/offer and inventory reads; search by title/brand/SKU/barcode; Enter-key exact barcode/SKU handling; decimal quantity step for kg/litre; cash, UPI, card, bank transfer, cheque, wallet and other payment modes; split tender; customer selection and Khata credit; server RPC for sale completion.
- Offline indicator exists, but the UI explicitly blocks billing while offline because a durable offline queue is not implemented. This is safer than pretending a local-only sale is committed.
- Scanner support is currently compatible with keyboard-wedge scanners that type into the search field; dedicated camera scanning/hardware validation is not evidenced.
- Do not change stock validation to client-only. Server-side transaction and idempotency remain authoritative.

### Inventory and procurement
- `client/src/components/SupabaseRetailerInventory.tsx`: on-hand/reserved/available balances, movement history, batches, expiry alerts, inward/damage/expiry/adjustment entry and batch reconciliation view.
- `client/src/components/SupabaseRetailerPurchasing.tsx`: low-stock/reorder suggestions and manual purchase-order creation.
- Existing migrations/tests cover GRN batch provenance, expiry guards, FIFO/FEFO consumption and supplier invoice matching.
- PR #19 adds batch provenance for positive adjustments and a guard that blocks generic uninspected returns; latest head CI passed. Return intake remains intentionally blocked until controlled inspection/disposition exists.
- Cost policy remains incomplete: freight/discount/other charge allocation and supplier invoice variance revaluation of remaining/consumed batch costs need accounting decisions.

### Orders, substitution and delivery
- `client/src/components/SupabaseOrderManagement.tsx`: order state filters, lifecycle actions, unavailable-item substitution catalogue and customer WhatsApp deep-link text for out-of-stock items.
- Customer substitution/repricing and delivery batch/proof paths have dedicated migrations and tests.
- WhatsApp deep link is user-initiated/manual; WhatsApp Business API delivery, template approval, opt-in, delivery receipts and failure recovery are not evidenced as complete.
- Do not promise instant delivery. Compute realistic store-specific estimates only after dispatch capacity, delivery assignment and zone data are reliable.

### Customer, payments and Khata
- Existing customer discovery/cart/checkout/order tracking, multi-store cart foundation, customer settings, loyalty and quick reorder surfaces are present in source tree.
- POS supports split tender and credit/Khata linkage. Store payments include COD collection, partial collection and refund records.
- Online payment gateway is not production-ready: do not turn on gateway payments until intent/capture/webhook/refund/reconciliation state machines are implemented and sandbox-tested.
- Order-level COD receipt allocation and reconciliation remains an open design issue; do not treat order receipts as an arbitrary invoice payment.
- Legacy POS refund can increase aggregate stock without batch-backed physical return inspection. Do not expose this path as a safe restock flow until replacement is implemented.

### Reports, loyalty and insights
- Reports include sales, payment, refund, inventory, supplier invoice, GST summary, Khata and order registers, with paged exports and scheduled monthly packs.
- Existing reorder logic is a deterministic velocity proxy; not yet proven to be a robust demand forecast.
- Loyalty and promotions exist, but earlier audit found a loyalty summary query that may select the wrong active program when multiple issuers exist. Correct issuer identity must be used before expanding rewards.
- Do not claim automated GST filing, bank reconciliation, AI forecasting or automated WhatsApp notifications without verified integrations and acceptance tests.

## 4. Gap register and priority

Priority definitions:
- **P0 — correctness/security:** blocks safe production use; fix before adding convenience features.
- **P1 — retailer core:** needed for a dependable pilot.
- **P2 — retention/automation:** add after P0/P1 workflows reconcile.
- **P3 — scale/optional:** defer until pilot evidence supports it.

| ID | Priority | Gap / risk | Competitor lesson | Lokli action and acceptance evidence |
|---|---|---|---|---|
| COMP-01 | P0 | Live marketplace catalogue RPCs still expose exact stock quantity to anonymous and authenticated callers; PR #13 code fix is not live and authenticated v1 compatibility is unresolved. | Customer discovery needs trustworthy availability, not exact internal stock counts. | Complete all caller compatibility checks; migrate legitimate retailer-only callers to protected API; return coarse availability to public customers; regression test anon, customer, retailer and admin. |
| COMP-02 | P0 | Returns/refunds are not one safe physical + financial workflow. | MARG supports returns/replacements; GOFRUGAL describes supplier returns/credit notes. | Implement separate customer return request, physical receipt, inspection/quarantine/disposition, batch provenance, refund/credit note and reconciliation. Keep generic return stock-in blocked until then. |
| COMP-03 | P0 | COD order receipts can be ambiguous across multiple invoices; online gateway lifecycle/reconciliation is incomplete. | Retail ERP accounting depends on traceable receipts and settlement. | Create order-level receipt ledger and deterministic allocation to invoices; reconcile COD cash handover, UPI references, refunds and outstanding. Keep gateway disabled pending full state machine. |
| COMP-04 | P0 | Identity authorities and migration lineage diverge; staging is not verified. | Competitor role/security features reinforce least privilege and auditable operations. | Close DB-01, AUTH-01, deployment topology and staging before applying production migrations. |
| COMP-05 | P0 | Store/team resource-state authorization gaps were found in live SECURITY DEFINER RPCs. | Role-based controls must apply consistently to every operation. | PR #45 adds active retailer/store/org checks to team roster and mutation RPCs; CI passed, but staging/live application remains blocked. Continue the 83-function review. |
| COMP-06 | P1 | POS speed and physical scanner/scale behavior need real-device validation. | MARG/GOFRUGAL emphasize fast barcode billing and weighted items. | Validate keyboard-wedge scanner, barcode duplicates, search latency, decimal weight units, MRP/tax, bill print/share and concurrent stock change. Camera scanning only if pilot users need it. |
| COMP-07 | P1 | PO → GRN → invoice variance/costing still has policy gaps. | GOFRUGAL three-way PO/GIN/GRN and price approval. | Add explicit variance queue/approval, freight/discount/tax allocation policy and cost revaluation only after accounting sign-off; test partial/free quantity and credit note cases. |
| COMP-08 | P1 | Stock availability can become stale between UI read and transaction. | Quick-commerce customer promise relies on accurate availability. | Keep server-side cart/sale validation; add reserve/commit/release concurrency tests and clear out-of-stock/substitution path. Never trust browser stock as final authority. |
| COMP-09 | P1 | Delivery estimate and exception handling need zone-level real pilot validation. | Quick commerce sells clarity and reliability, not just a timer. | Use store-entered operating hours, preparation estimate, delivery capacity and distance bands; show range/slot, update on delays and support customer contact. Do not promise fixed minutes without data. |
| COMP-10 | P1 | WhatsApp workflow is currently a manual deep link, not an integrated message lifecycle. | MARG markets invoice sharing; local merchants use WhatsApp heavily. | Keep manual WhatsApp as free-first MVP; add consent, message template, send log, fallback and status only when an approved API/provider is chosen. |
| COMP-11 | P1 | GST/finance feature claims must be distinguished from actual filing/bank integration. | MARG/GOFRUGAL advertise statutory reports and accounting integration. | Validate HSN/tax/discount/rounding and report totals; export accountant-ready registers first. Label filing and bank reconciliation as not integrated until verified. |
| COMP-12 | P2 | Loyalty issuer/beneficiary mapping may show incorrect balances with multiple programs. | GOFRUGAL/MARG use configurable loyalty to drive repeat visits. | Fix issuerId/beneficiary scope, expiry, redemption idempotency and refund reversal; test two retailers and one customer before campaign expansion. |
| COMP-13 | P2 | Customer retention and basket growth need measured, local tactics. | Public market reporting shows users split orders across apps and choose on price, assortment and availability. | Add reorder reminders, monthly basket, store-funded offers, saved lists and substitutions; track repeat rate, average basket, contribution margin and cancellation. |
| COMP-14 | P2 | Current reorder forecast is simplistic. | GOFRUGAL markets demand forecasting and GMROI-led purchasing. | Upgrade in stages: sales history → day-of-week/seasonality → lead time/MOQ/open PO → expiry risk → supplier reliability. Show confidence and explanation; never auto-place purchase without approval. |
| COMP-15 | P3 | Multi-store HQ stock transfer and central procurement not required for first single-mart pilot. | GOFRUGAL supports chain replenishment and warehouse distribution. | Design tenant-safe store groups and transfer ledger after multi-store demand is demonstrated. |
| COMP-16 | P3 | ONDC network integration not required before core store operations are stable. | ONDC seller enablement separates catalogue, fulfilment and network roles. | Keep future adapter-ready catalogue/order contracts; defer live ONDC certification/integration until operational readiness and business case. |

## 5. Recommended Lokli implementation architecture

### A. One authoritative transaction for each business event
- POS sale: invoice + payment receipt(s) + stock movements + batch consumption + Khata entry (if credit) in one server-side transaction.
- Online order: cart validation + reservation + store acceptance + billing + fulfilment + payment collection/reconciliation.
- Purchase: PO + goods receipt + batch creation + supplier invoice matching + payable ledger.
- Customer return: return request + physical receipt + inspection + disposition + refund/credit note; stock enters quarantine first and becomes saleable only after authorized disposition.
- COD: order-level collection receipt + explicit invoice allocations + cash handover/reconciliation.

### B. Separate three kinds of truth
1. **Commercial truth:** customer price, discounts, taxes, invoice, payment due.
2. **Physical truth:** on-hand, reserved, batch, expiry, damaged, quarantine, returned.
3. **Settlement truth:** cash/UPI/card collection, refund, COD handover, supplier payable and bank settlement.

Do not let one status field stand in for all three.

### C. Indian kirana-first user experience
- Fast search and keyboard-wedge barcode scanner compatibility.
- Loose goods with explicit unit/precision and operator-confirmed weight.
- Hindi/English-ready labels, INR formatting, Asia/Kolkata dates and GST/HSN fields.
- WhatsApp invoice/message as a manual, opt-in action in the initial free-first release.
- Low-stock, expiry, damaged-stock and pending-collection actions surfaced on the dashboard.
- Simple roles: owner/admin, manager, cashier, stock manager and viewer, with active membership checks on every protected operation.

## 6. Execution sequence — no feature duplication

1. **P0 closeout:** PR #13 compatibility/privacy, PR #14 delivery membership, PR #19 return movement guard, PR #45 team resource-state guard; then remaining AUTH-04 and migration lineage.
2. **Business transaction integrity:** returns/refunds implementation after policy approval; COD order receipt/allocation; batch costing policy; POS/stock reconciliation.
3. **Pilot-grade usability:** scanner/scale hardware checks, receipt print/share, low-stock/expiry tasks, substitution and delivery exception UAT.
4. **Retention:** loyalty issuer fix, reorder/monthly lists, store-funded offers and customer messaging consent.
5. **Intelligence:** reliable sales aggregation, forecast confidence, supplier lead time and margin/GMROI analytics.
6. **Scale:** multi-store replenishment, dark-store partnership model and ONDC integration only after pilot metrics justify them.

Each feature must first be mapped to existing routes/components/RPCs/migrations/tests. Extend existing modules; do not create parallel POS, inventory or payment systems.

## 7. Pilot scorecard — prove value before scaling

Measure per store and per zone:
- Catalogue completeness and stock accuracy.
- Order acceptance rate and unavailable-item rate.
- Substitution acceptance and cancellation rate.
- Pick/pack time and delivery time by distance band.
- POS sale success and stock/payment reconciliation variance.
- COD collection and cash handover variance.
- Refund/return turnaround and quarantined stock ageing.
- Repeat customer rate, average basket value and gross contribution after discounts/delivery.
- Supplier fill rate, invoice variance, expiry/damage and days of inventory.

No arbitrary benchmark target should be hard-coded before the pilot baseline is measured. Set targets with pilot retailers.

## 8. Public sources reviewed

1. GOFRUGAL RetailEasy features: https://www.gofrugal.com/retail/features/
2. GOFRUGAL retail chain features: https://www.gofrugal.com/retail-chain-features.html
3. MARG retail software: https://margcompusoft.com/retail/retail_software.html
4. MARG retail chain software: https://margcompusoft.com/retail/retail-chain-management-software.html
5. MARG grocery trade feature sheet: https://margbooks.com/mb-Grocery-Trade-Features.pdf
6. ONDC grassroots retail / seller enablement: https://www.ondc.org/pages/impact-retail.html
7. ONDC official homepage / seller and buyer roles: https://www.ondc.org/
8. Financial Express, “Quick commerce boom fragments user loyalty”, 19 May 2026: https://www.financialexpress.com/business/industry-quick-commerce-boom-fragments-user-loyalty-4245109/lite/
9. Financial Express, Blinkit/Zepto/Instamart comparison, 2026: https://www.financialexpress.com/market/blinkit-vs-zepto-vs-instamart-which-platform-is-winning-indias-quick-commerce-war/4351891/

## 9. Verification boundary

- This report is a source-backed product and architecture gap audit.
- Public competitor pages are vendor claims and market reporting; they do not prove private internal implementations.
- Lokli source files and existing test/audit evidence were inspected, but no browser-based full end-to-end test, physical scanner/scale test, retailer UAT or staging deployment was performed in this task.
- No code behavior, schema, production data, live database, deployment configuration or paid service was changed by this report.
