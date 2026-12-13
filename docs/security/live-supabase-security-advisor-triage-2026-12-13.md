# Live Supabase security advisor triage — 2026-12-13

Project: `lokli-dev` (`bfjbotflpnpaxqdobjwv`)

Scope: read-only inspection of Supabase security advisors, table privileges, and four anonymous-callable marketplace functions. No live database changes were made.

## 1. RLS-enabled tables without policies

The advisor reports seven RLS-enabled tables without policies:

- `inventory_batch_consumptions`
- `organization_invitations`
- `payment_gateway_webhook_events`
- `store_order_delivery_batch_items`
- `store_order_delivery_batch_verifications`
- `store_order_delivery_batches`
- `store_order_delivery_verifications`

A separate privilege query confirmed that neither `anon` nor `authenticated` has direct SELECT/INSERT/UPDATE/DELETE privileges on these tables. These are currently inaccessible through direct Data API table operations and appear to be intentionally RPC/server-only ledgers. Do not add broad policies merely to silence the advisor. Revisit only if direct client access is deliberately introduced.

## 2. Anonymous-callable SECURITY DEFINER marketplace functions

The advisor reports four functions callable by `anon`:

- `get_lokli_marketplace_store_catalog(uuid)`
- `get_lokli_marketplace_store_catalog_v2(uuid)`
- `get_lokli_marketplace_stores()`
- `get_lokli_marketplace_stores_v2()`

Read-only definition inspection confirmed:
- Both catalogue RPCs currently return exact unreserved `available_quantity` in live `lokli-dev`.
- The two store-directory RPCs return active retailer store discovery fields (name, address/locality/city and delivery radius). Their public exposure should remain an explicit product decision, not be revoked automatically.
- The branch already contains `20261212230000_hide_exact_marketplace_stock.sql`, which recreates catalogue v2 without `available_quantity`, revokes the legacy v1 catalogue RPC from public API roles, and keeps the v2 customer catalogue callable.
- The branch also contains `supabase/tests/marketplace_public_stock_privacy.test.sql`, which checks the privilege and result-shape contract.

**Live blocker:** the migration is not applied to `lokli-dev`. Live inspection still shows both catalogue RPCs returning `available_quantity`, and v1 remains executable by `anon` and `authenticated`. Do not claim this privacy issue is fixed in production.

## 3. Authenticated-callable SECURITY DEFINER functions

The advisor reports 83 functions executable by `authenticated`. This is a warning requiring function-by-function review, not proof that all 83 are exploitable. Lokli intentionally uses narrowly scoped RPCs for transactional operations while direct table writes are restricted.

Required review for each function:
- verify `auth.uid()` is required and never inferred from caller arguments;
- verify active organization/store membership and resource status;
- verify every supplied store/organization/order/PO ID belongs to the authorized scope;
- pin a safe `search_path` (or schema-qualify references);
- restrict EXECUTE grants to intended roles;
- test unauthorized, cross-store, cross-organization, suspended-resource, and replay cases.

Do not blanket-revoke these functions: doing so could break customer checkout, POS, procurement, GRN, delivery, payments and other core workflows.

## 4. Leaked-password protection

Supabase Auth leaked-password protection is currently disabled. Enabling it is an Auth project configuration change and is not included in this read-only audit. It remains a production-hardening action requiring explicit approval and post-change signup/password regression testing.

## 5. Other advisor findings

The advisor also reports multiple-permissive-policy and index/performance advisories. These require policy-overlap and query-plan review before changing policies or indexes; no speculative cleanup was made.

## 6. Release decision

- No live SQL writes, grants, function replacements, Auth configuration changes, migration-ledger edits, PR merges, or production deployments were performed.
- The isolated CI run `49097644060` previously passed type-check, tests, build, and local migration/security tests for the branch state containing the marketplace privacy migration.
- PR #49 remains an unmerged draft integration candidate.
- Live migration lineage remains a separate reconciliation gate; do not blindly replay branch migrations into the shared project.

This triage separates actual exposure from advisor warnings and records which changes are already present in branch code versus still absent from the live database.


## 7. Follow-up SECURITY DEFINER definition audit (read-only, 2026-12-13)

A second catalog-level audit inspected all 83 public-schema SECURITY DEFINER functions that are executable by `authenticated`:

- 79 of 83 function definitions explicitly reference `auth.uid()`.
- All 83 pin an explicit empty `search_path` (`SET search_path TO ''`).
- The four definitions without a literal `auth.uid()` reference are exactly the four anonymous-callable marketplace functions listed in section 2: the two catalogue RPC versions and two public store-directory RPC versions.
- The four public functions are not evidence of 4 additional unrelated authenticated-only functions; they are the same public marketplace surface already called out above.

This is a useful narrowing of the review, not a complete authorization proof. A literal `auth.uid()` reference does not by itself prove correct resource ownership, active membership, store/organization matching, role checks, or replay safety. Each RPC still needs behavioral tests against guessed IDs, cross-store and cross-organization access, suspended memberships/resources, and idempotency/replay cases. No EXECUTE grants were changed.

Observation timestamp from the Supabase advisor snapshot: 2026-12-13 16:50 UTC. This remains a read-only snapshot, not a live remediation.
