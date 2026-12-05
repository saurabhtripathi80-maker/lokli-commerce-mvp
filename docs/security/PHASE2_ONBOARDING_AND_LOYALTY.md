# Phase 2 — Admin Onboarding and Customer Loyalty Access

**Branch:** `feature/lokli-foundation-scope`  
**Status:** Implemented on feature branch; automated validation passed.  
**Production status:** Not deployed. The new SQL migration has not been applied.

## Implemented

### Admin-controlled retailer provisioning
- Admin-only query lists pending retailer companies, their active stores and Lokli accounts without a platform profile.
- Admin-only mutation links a selected account to a selected pending retailer company and active store.
- Provisioning creates the retailer platform profile, activates the pending retailer company and writes an audit event in one database transaction.
- Client-supplied IDs are selection inputs only; the server re-checks user, company type/status, store/company relationship and existing profile before writing.

### Verified customer-account linking
- Added nullable unique `retailCustomers.customerUserId` to associate a store customer record with one authenticated Lokli user.
- Added an additive SQL migration and Drizzle journal entry. The migration is committed but **not run**.
- Admin-only query lists unlinked customer records at active stores.
- Admin-only mutation links a selected user to a selected store customer record, creates the customer platform profile and records an audit event in one transaction.
- The customer account link is required for customer-specific loyalty access.

### Loyalty authorization
- Customer loyalty balance/history now derives the customer record and store from the authenticated session; the browser no longer sends a customer ID.
- Loyalty program lookup is scoped to the linked customer's store, not the first active retailer programme in the whole database.
- Reward redemption no longer accepts a customer ID from the browser.
- Redemption point deduction uses a conditional database update inside a transaction, so concurrent redemption attempts cannot both spend the same balance.
- Retailer loyalty-rule configuration derives the issuing store from the authenticated retailer membership and verifies that the beneficiary belongs to that store.
- Manual points-award and repayment-award procedures were removed from the client-callable router. Reward awards must be triggered by trusted server-side order/payment events, not a client claim.
- Credit-facility administration remains admin-only pending a complete verified workflow.
- Admin redemption fulfilment update is now scoped to the selected redemption row.

### Customer UI
- Removed the hardcoded customer ID from the loyalty page.
- Sample points/catalog are explicitly labelled as a demo preview.
- Redemption is disabled until the customer account has a verified link.

## Automated validation completed

GitHub Actions on commit `29bd9c9c590c901c6460aa540cad2aac2ba48b6e`:
- TypeScript check: passed
- Vitest: 17 test files passed; 91 tests passed, 1 skipped
- Production build: passed

This validates compilation, automated test coverage and build output. It does not validate the new migration against a real database, prove live identity verification, or certify financial/regulatory readiness.

## Wallet status

The existing schema has wallet account/transaction tables, but there are no wallet balance or wallet mutation procedures exposed through the platform router. No wallet APIs were added in this phase. Real-money wallet functionality remains blocked until payment-provider verification, account ownership mapping, ledger reconciliation, refunds, and applicable Indian regulatory review are completed.

## Migration

File: `drizzle/0024_customer_account_link.sql`

Adds a nullable unique `customerUserId` column to `retailCustomers`. Existing rows remain unlinked and retain their current data. No automatic customer-to-user matching is attempted. Admin must verify identity before linking an existing customer record.

**Do not run this migration against production yet.** First back up the database, inspect the target schema, test the migration on a disposable/staging copy, and validate the rollback/forward-repair plan.

## Remaining work / limitations

- Retailer onboarding currently provisions an existing pending retailer company and active store; it is not yet a full self-service application, KYC/document collection or approval queue.
- Customer account linking is admin-controlled; a safe OTP/phone-verification process and duplicate phone reconciliation are still needed.
- Loyalty award generation must be connected to verified paid/completed order and repayment events, with idempotency enforced at the database level.
- Loyalty balance/ledger reconciliation, expiry, reversal and fraud controls remain to be completed.
- The current schema's wallet records remain customer-record keyed; no live wallet is enabled.
- Customer and retailer IDs in legacy records must not be bulk-linked without verified matching.
- CI and the PR review must pass before merge. The migration must remain unapplied until explicit approval.
