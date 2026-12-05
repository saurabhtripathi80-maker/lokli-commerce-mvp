# Phase 1 Security Review — Retailer Access Hardening

**Branch:** `feature/lokli-foundation-scope`  
**Status:** Initial hardening committed; review and automated validation still required.  
**Production status:** Not deployed. No database schema or data migration was run.

## Changes in this branch

1. Added `server/_core/retailerAccess.ts`.
   - Resolves the active retailer company and store from the authenticated user's `platformProfiles` record.
   - Requires an active retailer company and active store belonging to that company.
   - Fails closed when the database is unavailable or the user has no active retailer profile.
   - Checks that a purchase order belongs to the resolved retailer company.
   - Checks that a POS transaction belongs to the resolved store before refund.
   - Verifies that a selected supplier company is active and has a currently supported supplier company type.

2. Hardened `server/routers/retailer.ts`.
   - Private retailer reads and all retailer mutations now require authentication.
   - Store/company identifiers are no longer accepted as the authority for retailer scope.
   - POS cashier identity and store are derived server-side from the authenticated user profile.
   - Purchase-order operations verify ownership before updates/receiving.
   - Refunds verify transaction/store ownership and pass the authenticated actor to the audit record.
   - Only the published supplier catalogue remains public and read-only.

3. Updated retailer UI calls to stop sending hardcoded tenant identifiers for the protected endpoints.

4. Changed the no-database fallback for retailer membership display from owner to viewer.

5. Updated session verification to reject a signed session whose `appId` does not match the current app configuration.

6. Added a GitHub Actions workflow to run dependency installation, TypeScript checking, tests and build for feature branches and pull requests.

## Important operational behavior

Retailer APIs now require both:
- a valid authenticated session; and
- an active retailer profile linked to an active company and store in the database.

A prototype role-selection click is not a real login or store membership. If the current demo database does not contain these mappings, retailer API requests will be denied rather than falling back to sample tenant ID 1. The correct next step is to provision and verify a real retailer profile through an authorized onboarding/admin flow, not to restore client-supplied IDs.

## Remaining security work — do not treat as production-ready yet

- **Platform wallet/loyalty/credit endpoints:** several authenticated procedures still accept beneficiary, issuer or retailer/customer IDs from the client. They need resource-level authorization and separate ledger/reconciliation review before enabling value-bearing operations.
- **Commerce cart endpoints:** Shopify cart operations remain public. Cart ownership/session binding and checkout authorization need a separate review.
- **Network overview and order tracking:** public network summaries and order-reference tracking need data minimization, access/anti-enumeration review and explicit public/private field boundaries.
- **Role/profile lifecycle:** define and test a secure admin-controlled retailer onboarding and membership assignment process; prevent self-service privilege escalation.
- **Supplier Network:** current company types cover manufacturer/distributor but do not yet fully represent wholesaler and local supplier. Add those as reviewed schema migrations with explicit supplier memberships.
- **Store-scoped analytics:** some existing dashboard payment/delivery aggregates are not fully scoped to the selected store because the current order model does not consistently link all events to a store.
- **POS/payment correctness:** inventory deductions, stock concurrency, idempotency, payment-method settlement, partial refunds and tax calculations need transactional fixes and tests before real counter operations or real-money use.
- **RLS/database policy:** review all database access paths and hosting/database permissions. Application middleware is not a replacement for database-level protections where supported.
- **Secrets:** scan current and historical Git history. Rotate any credentials found in public history. This review does not certify that the repository is secret-free.

## Validation completed

At commit `0a49557f0fc41a154efa26ec4a5ae67a333c56e7`, GitHub Actions completed successfully:
- TypeScript check: passed
- Vitest: 16 test files passed; 85 tests passed, 1 skipped
- Production build: passed

This validates the checked branch snapshot only. It does not certify live database policies, payment settlement, multi-tenant security beyond the tested paths, or production deployment readiness.

## Required validation before merge/deployment

- CI type-check, tests and production build pass.
- Add negative authorization tests for unauthenticated users, non-retailer users, missing profiles, inactive stores, cross-company purchase orders and cross-store POS refunds.
- Validate existing UI integration with a real authorized retailer profile.
- Review the CI result and full PR diff.
- Do not merge or deploy until the remaining high-risk endpoints and transaction integrity are reviewed.
