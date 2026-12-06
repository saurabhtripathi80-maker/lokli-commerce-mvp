# Lokli Foundation: Product Scope, Architecture and Delivery Plan

**Status:** Approved product direction; implementation plan  
**Repository:** `lokli-commerce-mvp`  
**Branch:** `feature/lokli-foundation-scope`  
**Runtime impact:** Documentation only. No application, database, migration, credential, or deployment changes are made by this document.

## 1. Product direction

Lokli is a **local commerce and supply-chain operating network** for Indian local marts and their nearby customers. It is not only a customer ordering app and it is not a warehouse-led quick-commerce model.

The product must work with independent stores, store-specific pricing and stock, retailer-managed fulfilment, and supplier-to-retailer purchasing.

## 2. Confirmed scope

### Retailer Store OS
- Store dashboard and business overview
- POS/billing, barcode support and weighted/loose products
- Store catalogue, SKU/barcode mapping and pricing
- Inventory balances, stock movements, damage and expiry
- Customer orders, order acceptance and available/unavailable item handling
- Purchasing and supplier management
- Customer management, Khata/credit and payment history
- Delivery coordination, reports, GST exports and business insights

### Customer Marketplace
- Nearby participating marts and store-specific catalogues
- Search, product availability and store-specific pricing
- Cart, checkout, order status, reorder and customer support
- Customer wallet, loyalty and group-buying participation

### Supplier Network
Supplier Network is the replacement for the old manufacturer-production direction. Supplier participant types are:
- Manufacturer
- Distributor
- Wholesaler
- Local supplier

Supplier capabilities:
- Business profile and verification
- Product catalogue and retailer SKU mapping
- Price lists, MOQ, lead time and availability
- Retailer quote requests and quote comparison
- Purchase-order acceptance
- Dispatch and invoice tracking
- Payment status and supplier performance

A manufacturer is a **supplier type**, not a separate production-management role in Lokli.

### Delivery Network
- Rider onboarding and verification
- Delivery offers and assignment
- Pickup and delivery status events
- Earnings and delivery history
- COD reconciliation
- Retailer staff fallback when no rider accepts

### Admin Control Tower
- User, retailer, store, rider and supplier approvals
- Store and participant status controls
- Order and dispute monitoring
- Payment and settlement monitoring
- Campaign oversight
- Platform health, audit trail and operational reporting

### Shared capabilities for Retailers and Customers
Wallet, Advanced Loyalty and Group Buying belong to **both Retailers and Customers**. They are not supplier modules.

**Wallet**
- Separate retailer and customer wallet accounts
- Append-only wallet transaction ledger
- Reconciliation and reversal records
- No direct/manual balance editing

**Advanced Loyalty**
- Retailer-to-customer rewards and platform programmes
- Earn and redeem rules, tiers, referrals and campaigns
- Expiry, reversals and abuse checks
- Points are not cash and must never be mixed with wallet balances

**Group Buying**
- Retailer creates a campaign with target quantity and deadline
- Customers join and may invite others
- Campaign succeeds only when the target is met under the published rules
- Failed/expired campaigns follow an explicit cancellation and refund workflow
- Campaign status, payment status and fulfilment status remain separate

## 3. Explicitly out of scope for the current build

- Manufacturer production planning, BOM, factory operations or production batches
- Lokli-owned warehouse or warehouse-management workflows
- A Lokli-owned dark-store network as a launch dependency

The data model should remain extensible, but these modules must not be added to current navigation or represented as working features. A future dark-store partnership can be evaluated separately after a retailer demonstrates sustained local demand and is willing to invest.

## 4. Non-negotiable architecture rules

### Store and company isolation
- Every retailer-owned record must be scoped to a verified company/store membership.
- Never trust a client-supplied `storeId`, `companyId`, `retailerCompanyId`, role, or cashier identity as proof of access.
- Derive the actor and permitted store scope from the authenticated server-side session and membership records.
- A user belonging to one store must not read or mutate another store's private data.
- Public access, where needed for the marketplace, is read-only and limited to published store/catalogue information.

### Separate financial and reward ledgers
These are distinct records and must not be combined:
1. Payment transactions and payment events
2. Retailer/customer wallet transactions
3. Customer Khata/credit entries
4. Loyalty points ledger

Each ledger needs immutable entries, references to the originating action, reversal/adjustment records, actor identity and audit timestamps. A payment success callback must be verified and idempotent before an order or wallet is credited.

Wallets that hold monetary value require a separate payment-provider and applicable Indian regulatory/compliance review before real-money launch. Do not assume a database balance alone is a compliant wallet.

### Product and inventory correctness
- Use a stable SKU/variant identity; a display handle is not sufficient as the long-term stock identity.
- Store product/order line price, tax and description snapshots at transaction time.
- Support decimal quantities and explicit base units for loose/weighted products.
- Record inventory changes as immutable stock movements; maintain a balance as a derived/current projection.
- Reserve stock during checkout and release it on rejection, cancellation or expiry.
- POS deductions and online reservations must be atomic and protected against concurrent overselling.

### Order, payment and fulfilment state
- Order state, payment state and delivery state are separate state machines.
- Partial fulfilment, unavailable items, partial payments and partial refunds must be represented explicitly.
- Refund records must not claim that money was returned unless the payment provider confirms the reversal.
- Mutating endpoints need idempotency protection for retries and duplicate callbacks.

### Security and operations
- No unauthenticated write endpoints for business, payment, inventory, wallet, loyalty or campaign operations.
- Enforce role and resource-level authorization on the server, not only in the UI.
- Use database row-level security where supported, plus server-side checks.
- Keep service-role credentials server-side only.
- Add audit events for privileged actions and financial adjustments.
- Use durable/shared rate limiting for production; in-memory limits alone are not sufficient across multiple app instances.
- Do not run destructive schema pushes against production. Use reviewed, versioned, additive migrations with backups and a rollback plan.

## 5. Implementation sequence

### Phase 0 — Baseline and safety
- Confirm the active repository, branch, runtime and database used by the deployed app.
- Separate demo/sample data from live persisted data.
- Inventory existing tables and routes before changing them.
- Scan current and historical repository content for accidentally committed secrets; rotate exposed credentials if found.
- Capture baseline build/test results where a runnable environment is available.

### Phase 1 — Identity, authorization and tenant isolation
- Decide the single source of authentication for the deployed app.
- Map authenticated users to platform profiles, companies, stores and memberships.
- Add server-side role and store-scope authorization.
- Convert public mutations to authenticated, authorized operations.
- Remove hardcoded tenant/user defaults from live business writes.
- Add negative tests for cross-store and cross-role access.

### Phase 2 — Core Retailer + Customer transaction correctness
- Align catalogue, SKU, store pricing and stock.
- Make POS, checkout, inventory reservations, order state and payment state transactional.
- Add idempotency, audit trail and reversal handling.
- Validate weighted quantities, taxes and partial fulfilment.

### Phase 3 — Supplier Network
- Standardize supplier types and profiles.
- Map supplier catalogue items to Lokli SKUs.
- Add price lists, MOQ, lead time and availability.
- Complete quote → purchase order → acceptance → dispatch → invoice tracking.

### Phase 4 — Wallet, Advanced Loyalty and Group Buying
- Implement separate retailer/customer wallet ledgers.
- Implement points ledger and reward rules separately from wallet money.
- Add group campaign lifecycle, participant commitments and failure/refund paths.
- Add reconciliation and abuse-prevention tests before enabling real value.

### Phase 5 — Delivery, Admin Control Tower and insights
- Add delivery job assignment and COD reconciliation.
- Complete admin approvals, disputes, audit and monitoring.
- Add trustworthy operational analytics only after event/data quality is established.

## 6. Release gates

Do not enable live payments, wallet value, Khata automation or production-wide onboarding until these checks pass:
- Unauthenticated write attempts are rejected.
- Cross-store and cross-company access tests are rejected.
- Duplicate requests/callbacks do not duplicate orders, stock deductions, wallet credits or points.
- Concurrent checkout/POS tests do not oversell stock.
- Partial payment, partial fulfilment and partial refund scenarios reconcile correctly.
- Wallet, Khata, payment and points ledgers reconcile independently.
- Failed group-buy campaigns follow the documented cancellation/refund path.
- Build, type-check and automated tests pass in the actual deployment environment.
- Production migrations have a backup, review and rollback plan.

## 7. Current repository observations to address

These are review findings, not claims that the features are complete:
- The current backend still uses the Manus authentication/session integration; a separate Supabase project exists, but its existence does not mean this app is connected to it.
- Retailer and commerce router files contain write procedures exposed through public procedure definitions. These need an authorization review before live use.
- Retailer operations contain fixed/default tenant and user identifiers in parts of the flow. These must be replaced by authenticated membership-derived scope.
- Retailer and customer surfaces contain hardcoded/demo values. Demo mode must be visibly separated from live persisted data.
- The app still contains legacy manufacturer-oriented routes/schema concepts. These need a compatibility-aware transition to Supplier Network; do not drop legacy data blindly.
- The current group-buying route is not yet a complete campaign lifecycle.
- Existing wallet/loyalty-related schema or UI elements must be audited and reused where sound; do not assume they are production-ready ledgers.

## 8. Change-control rule

Work on a feature branch and review changes before merging to `main`. Do not change the separate Apper project or Supabase project as a side effect of repository work. Do not apply database migrations or deploy without a separate, explicit go-ahead after the migration and deployment impact is explained.
