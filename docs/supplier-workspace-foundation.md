# Lokli Supplier Workspace Foundation

## Product boundary

- Supplier is a first-class, independent workspace inside Lokli Business.
- Retailer remains an independent workspace inside Lokli Business.
- Admin remains a protected workspace inside Lokli Business.
- Customer remains an existing module in the same application during development and testing. Do not extract, split, or separately deploy it until the full platform is complete and tested.
- Preserve the existing Manufacturer/Brand functionality. Do not relabel Manufacturer as Supplier or delete its routes/data.

## Existing implementation discovered

- `platformProfiles.platformRole` currently supports manufacturer, retailer, customer, admin; supplier is absent.
- `PlatformRoleContext` and role selection currently use manufacturer, retailer, customer, admin.
- `companies.companyType` currently supports manufacturer, brand, retailer, distributor; supplier is absent.
- `workspaceMemberships.workspaceRole` has manufacturer and retailer roles but no supplier-specific roles.
- `supplierCatalog`, `purchaseOrders`, and `purchaseOrderLines` already exist.
- Retailer-side PO creation, confirmation/status updates, and receiving logic exist in `server/db.ts`; these are not proof of a complete supplier-facing workflow.
- Existing PO functions include default company/store IDs and need ownership checks before real supplier access is enabled.

## Target supplier journey

1. Supplier registration: account, company profile, contact details, GSTIN (optional where legally appropriate), business address, service territory, bank/payment details only when needed, document submission, and pending verification state.
2. Admin review: approve, reject with reason, suspend/reactivate, audit every decision.
3. Supplier workspace: company dashboard, staff membership and role permissions, profile, catalogue, retailer connections, purchase orders, dispatch, invoices, receivables, payment history, reports, settings.
4. Catalogue: select products from Lokli Master Catalogue or submit a new product/local brand for moderation; supplier-specific SKU, pack size, tax classification, price, MOQ, lead time, availability, and status.
5. Retailer connection: retailer requests supplier connection; supplier accepts/rejects; both sides can see connection state. No retailer data is exposed before authorization.
6. Commercial terms: retailer-specific price list, MOQ, delivery schedule, credit period, payment terms, cash discount, scheme/offer, effective dates, and approval history. Defaults are negotiated values, never assumed market-wide.
7. Purchase order: retailer drafts/submits PO; supplier sees only POs addressed to its company; supplier confirms, rejects, or proposes line/quantity/date changes; retailer accepts modifications.
8. Fulfilment: supplier marks preparing/dispatched with dispatch note and expected delivery; retailer performs goods receipt with accepted, shortage, and damaged quantities; accepted quantities update only that retailer's inventory.
9. Invoice and settlement: supplier invoice references PO and goods receipt; partial payments, due dates, credit notes/returns, outstanding balance and reconciliation are auditable.
10. Notifications and reports: actionable alerts for PO, dispatch, GRN discrepancy, invoice due, payment received, and connection status.

## Security and data ownership requirements

- Derive user ID, active company ID, and workspace role from the authenticated server context and verified membership. Never trust client-supplied company/store IDs as authorization.
- Every supplier query/mutation must scope by authenticated supplier company ID and validate the related PO/connection belongs to that company.
- Every retailer query/mutation must scope by authenticated retailer company/store and validate related supplier connection and PO ownership.
- Admin actions require explicit admin authorization and audit metadata.
- Remove production defaults such as companyId=1/storeId=1 from authenticated workflows; missing identity must fail closed.
- Use transactions for PO state changes, receiving, invoice posting, and ledger updates.
- Validate state transitions on the server; do not permit arbitrary status jumps.
- Keep an audit record for commercial-term changes, PO changes, receiving adjustments, invoices, payments, and admin decisions.
- Do not store sensitive bank credentials or payment secrets in plain text.

## Implementation gates

### Gate 1 — identity and schema
Add supplier role/company type and supplier workspace membership roles through a reviewed migration. Update shared role types only after backend role semantics are defined. Preserve existing role values and data.

### Gate 2 — authenticated supplier workspace
Add supplier routes and navigation, company-scoped server procedures, registration/profile onboarding, and admin verification. No supplier can access another supplier's data.

### Gate 3 — catalogue and retailer connections
Add moderated master-catalogue submissions, supplier offers, connection requests, approvals, and retailer-specific commercial terms.

### Gate 4 — procurement lifecycle
Connect supplier-side PO inbox/actions with existing retailer PO functions; add modifications, dispatch, goods receipt reconciliation, invoices, and ledger.

### Gate 5 — validation
Run migrations on a disposable/test database; typecheck, lint, unit/integration tests; test supplier A vs supplier B isolation, retailer A vs retailer B isolation, cross-company PO access denial, admin approval, and end-to-end procurement. Do not mark production-ready until these pass.

## Non-goals for this workstream

- Do not extract the Customer module into a separate app.
- Do not remove or rename Manufacturer/Brand features.
- Do not connect paid services or incur new costs without explicit approval.
- Do not claim completion based only on UI or schema changes.

## Gate 1 implementation record — 9 December 2026

Prepared on `feature/supplier-workspace-foundation`:

- Added `supplier` to the platform profile role and company type enums.
- Added supplier to network organization roles.
- Added scoped workspace roles: `supplier_owner`, `supplier_manager`, `supplier_catalog`, `supplier_orders`, and `supplier_finance`.
- Updated the client platform-role type so it can represent a supplier role.
- Added Drizzle migration `0024_supplier_workspace_roles.sql`, journal entry 24, and the matching `0024_snapshot.json`.
- Preserved the prior `0023_snapshot.json` unchanged.

**Deployment status:** migration is committed to the feature branch only. It has not been run against any live or development database. No existing user/company records were changed. No Supplier route or UI entry has been exposed yet; that must wait for authenticated company membership and server-side authorization.

**Next gate:** implement supplier identity onboarding and membership resolution from the authenticated server context, then enforce company ownership before exposing supplier queries or mutations.
