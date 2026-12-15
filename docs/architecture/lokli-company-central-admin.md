> **Current implementation checkpoint — 2026-12-15 (authoritative):** The Company Admin route currently contains the one-time owner bootstrap UI, not a completed Admin dashboard. The configured owner bootstrap is live in Supabase and email OTP is the only enabled verification method; mobile OTP remains disabled pending SMS provider setup. The dashboard, KPI target/actual screens, delegated staff management, dispute queue, platform governance, and full authenticated acceptance tests remain incomplete. The current Vercel Preview for commit `9654af4` is READY. Earlier sections below are historical design and checkpoint notes; where they conflict with this paragraph or the final “Current implementation checkpoint” section, this paragraph and the final checkpoint govern. Do not change Retailer, Customer, or Supplier application workflows while completing the Company Admin scope. Do not merge the PR, apply further live migrations, grant additional roles, or deploy to production without separate explicit approval.

Date: 2026-12-14
Status: SUPERSEDED — previous fixed-email Company Admin design retired on 2026-12-15; new Admin requirements and access model pending
Branch: `feature/supabase-unified-auth-no-manus-2026-12-14`

## Product decision

The company-owned Central Admin is Lokli's internal platform operations and governance workspace. It is not a fourth marketplace participant workspace and must never be a Customer, Retailer, or Supplier account with a client-selected role.

The existing legacy AdminHub is not the target product. Its current mixed legacy APIs, placeholder actions, and split authentication paths must not be extended as the company control plane. Existing authorization gates and backend protections must remain fail-closed until their replacements are implemented and tested.

## Company control plane

The Central Admin is responsible for platform-wide oversight across the three participant workspaces:

1. Customer
2. Retailer / Local Mart
3. Supplier / Distributor

It must support the following capabilities.

### 1. Executive overview and KPIs
- Platform-wide overview with freshness timestamps and source coverage.
- KPI catalogue: metric definition, owner, formula/source, reporting grain, target, threshold, effective dates, and status.
- Targets by platform, city/region, participant type, cohort, and time period where supported by source data.
- Actual vs target, trend, variance, and drill-through to authorized source records.
- Separate measured facts from forecasts, manually entered targets, and estimated values.
- No fabricated sample metrics or hard-coded revenue/user charts in production views.

Initial KPI families:
- Customer: active customers, repeat purchase, order completion, complaint rate.
- Retailer: verified/active stores, order acceptance, fulfilment, cancellations, stock accuracy.
- Supplier: verified suppliers, PO acceptance, fill rate, lead time, invoice discrepancy.
- Platform: GMV, completed orders, take rate/revenue where actually recorded, dispute resolution time, service availability.
- Trust and safety: unresolved disputes, SLA breaches, suspicious activity requiring review.

### 2. Participant and business governance
- Search and view customer, retailer/store, supplier, and organization records.
- Verification/review queues and status history.
- Suspend, restrict, reinstate, or close accounts only through explicit, reasoned, permission-checked workflows.
- Store/organization ownership and membership visibility without bypassing tenant isolation.
- No ability to silently impersonate a participant.

### 3. Dispute and case management
- Unified case queue across customer, retailer, supplier, order, payment, delivery, product, and platform-policy disputes.
- Case reference, parties, linked records, category, severity, evidence, timeline, assigned operator, SLA, status, decision, reason, and appeal history.
- Evidence access must be purpose-limited and audited.
- Decisions and financial adjustments must be separate actions. Refunds, wallet changes, settlement changes, or ledger adjustments require their own server-side authorization and idempotency controls.
- Every state transition records actor, timestamp, reason, and before/after values.

### 4. Platform matrix and policy controls
- Manage feature/module availability by workspace, plan, region, participant eligibility, and rollout cohort.
- Manage permission matrix and delegated company staff roles.
- Configure platform policies and operational thresholds with versioning, effective dates, approval rules, and audit history.
- Feature flags must default safely and must not be a substitute for backend authorization.
- Matrix changes must never grant a participant access to another store or organization.

### 5. Operations and platform configuration
- Announcements and service notices.
- Support queues and SLA monitoring.
- Operational health and integration status.
- Controlled settings for supported platform rules.
- No arbitrary SQL, secret display, unrestricted data export, or unrestricted account mutation in the browser.

### 6. Audit, access, and staff management
- Company-owned initial Super Admin principal.
- Future delegated roles: Operations Admin, Support/Disputes Admin, Finance Admin, Catalogue Admin, Analytics/KPI Admin, and read-only Auditor.
- Least privilege; sensitive permissions separated by domain.
- MFA for privileged staff; session expiry and revocation.
- Immutable or append-only audit events for grants, policy changes, case decisions, account restrictions, exports, and financial operations.
- Two-person approval for designated high-impact operations.
- Emergency break-glass access is time-limited, justified, notified, and audited.

## Company identity separation — mandatory invariant

The company-owned Central Admin principal is independent of marketplace participant accounts.

- It is not a Customer, Retailer, Supplier, or Delivery Person account and must not be represented by a participant role or participant onboarding flow.
- It receives no retailer/supplier organization membership, store membership, customer-store relationship, cart, wallet, or participant entitlement merely because it can sign in.
- Its authorization identity is the immutable Supabase Auth UUID held only in the private company Admin grant registry. The grant is not derived from `public.profiles.role`, email, phone, `user_metadata`, organization membership, or a participant account.
- If the existing Auth signup trigger automatically creates a default `public.profiles` row, that row must not confer participant access or be used as the company authorization source. The trigger and all profile-dependent customer onboarding paths must be reviewed before provisioning the company principal; do not create an Admin principal through public signup.
- Company staff permissions are separate from participant roles. The first Super Admin is claimed only by the fixed `admin@lokli.com` Auth identity after email confirmation, server-written `company_staff` metadata, and a private one-time database latch. No developer-held bootstrap token or client-selected role is used. Revocation must take effect on the next protected request.
- Admin can govern participant records through explicitly authorized company operations, but must never sign in as, impersonate, or inherit the permissions of a participant.

## Identity and authorization architecture

- Supabase Auth provides the staff sign-in session.
- Platform Admin grants live in a private schema/table inaccessible to browser roles.
- The backend verifies the Supabase JWT and resolves an active grant server-side on every protected request.
- The grant is bound to the immutable Supabase Auth UUID, not email, phone, display name, or user-editable metadata.
- Grant provenance, actor, reason, creation time, revocation time, and approval record are stored.
- No browser service-role key. No client-side role is authoritative.
- No general self-service Admin registration, participant self-promotion, or first-user auto-admin trigger. The only exception is the explicit one-time owner bootstrap for the fixed company mailbox, which requires verified email and a private database latch.
- Initial company-owner bootstrap requires a controlled out-of-band verification/approval process. Do not create or promote a real account until that process is independently verified and explicitly approved.
- Legacy MySQL Admin identity linking is a separate migration concern. Do not assume the old Admin role maps to the company-owned principal.
- Existing legacy Admin-protected APIs and OAuth dependencies remain protected until migrated route-by-route and covered by regression tests. Manus OAuth retirement is a later cutover, not a shortcut.

## Implementation phases and exit criteria

### Phase A — product and security foundation
- Freeze the existing AdminHub as legacy; do not add new company-control features to it.
- Complete route/API inventory and data-source mapping for each Admin capability.
- Define private grant registry, staff roles, permissions, audit schema, bootstrap flow, and revocation model.
- Build a new Central Admin shell with no privileged actions until server authorization is available.
- Add schema and authorization tests through CLI-generated migrations and isolated local Supabase replay.

Exit: reviewed architecture, clean-install migrations, fail-closed authorization tests, and no live grant.

### Phase B — trusted company Admin access
- Implement private grant registry and server-only resolver.
- Implement owner bootstrap/verification and MFA/session controls.
- Add tests for no self-promotion, unauthorized Supabase sessions, grant revocation, expired sessions, and audit completeness.
- Verify using a legitimate company-owned test principal without promoting the existing customer account.

Exit: one verified company Admin can sign in and only receives explicitly granted permissions.

### Phase C — read-only company operations
- Executive overview, KPI definitions/targets, platform health, participant search, and read-only dispute queue.
- Bind every metric to real source data and show freshness/coverage.
- Enforce privacy and store/organization boundaries.

Exit: read-only E2E passes across all three workspaces and Admin.

### Phase D — controlled workflows
- Case assignment and dispute decisions.
- Verification queues and account restrictions.
- Platform matrix, feature flags, policy versioning, and delegated staff roles.
- High-impact action approvals and audit trails.

Exit: authorization, audit, idempotency, tenant isolation, and workflow E2E tests pass.

### Phase E — legacy retirement
- Migrate all legacy-protected procedures while preserving business and tenant boundaries.
- Unify catalogue Admin authorization with the private grant resolver while retaining RLS/RPC enforcement.
- Retire Manus OAuth and legacy session context only after no protected route depends on them.
- Complete staging acceptance and production rollout with rollback plan.

Exit: no runtime dependency on Manus OAuth for any workspace or platform operation; all release gates pass.

## Explicit non-goals and safety boundaries

- Do not extend the current legacy AdminHub as the final product.
- Do not grant Admin to the existing customer profile.
- Do not infer company ownership from email, phone, or metadata.
- Do not expose private grants or service-role credentials to the client.
- Do not perform live database migrations, role grants, account restrictions, financial adjustments, merge, or production deployment without the required separate approval.
- Do not claim a KPI, dispute, or control workflow is operational until backed by real data and tested server-side authorization.


## Implementation checkpoint — 2026-12-14

- Removed the legacy AdminHub and AdminControls page files from the active feature branch.
- Removed the old AdminRouteGate and Manus OAuth startLogin dependency from the Admin root route.
- Removed the public homepage's legacy Admin Portal links.
- Added a distinct `/company-admin` entry page that explains the company control-plane purpose and fails closed. A normal Supabase login is explicitly not treated as an Admin grant.
- Legacy `/admin` and the known legacy subroutes redirect to `/company-admin`.
- Customer, Retailer and Supplier route definitions were not changed by this retirement.
- The old backend Admin procedures and their authorization guard are intentionally retained for now. They still have dependencies and cannot be safely deleted until their business operations are migrated to the private company-grant resolver and regression-tested.
- This is a branch-only UI retirement checkpoint, not a completed Admin product. Private grant registry, company-owner bootstrap, Supabase-only Admin resolver, KPI target management, real dispute workflows, platform matrix, audit workflow integration, and all-workspace authenticated E2E remain pending.
- No live Supabase migration, account grant, production environment change, merge, or deployment was performed.


## Verification and security follow-up — 2026-12-14

- Latest source commit checked: `751a388963a05db33a0f80e074fd59426c2b7213`.
- GitHub Actions push run #2508: both jobs passed — Type-check/tests/build and Supabase migrations/procurement DB tests.
- GitHub Actions pull-request run #2509: both jobs passed — same two jobs.
- Vercel commit status for this exact SHA: success; deployment completed for project `lokli-ecommerce-mvp`.
- These results verify the current branch build and isolated migration/test pipeline. They do not prove all-workspace authenticated E2E, production DB migration, or the unfinished Company Admin capabilities.
- The earlier CI failures (stale AdminHub test import, missing React runtime import, malformed OCR fixture newline) were corrected before this green checkpoint.
- No live Supabase migration, account grant, auth setting/secret change, PR merge, or production deployment was performed.

### Read-only Supabase security review

- `private.lokli_document_counters` has RLS disabled, but the live privilege check shows `anon` and `authenticated` do not have SELECT permission on the table. The private schema itself is not usable by `anon`; authenticated has schema USAGE but no table SELECT.
- The only function found referencing this counter table is `private.next_lokli_document_number(text)`, a SECURITY DEFINER helper that is not executable by `anon`, `authenticated`, or `service_role` directly.
- The helper is called by the authenticated-facing `public.create_lokli_manual_purchase_order(...)` SECURITY DEFINER RPC. That public RPC requires a separate input/authorization review; its existence does not make the counter table directly readable through the Data API.
- Conclusion: the RLS-disabled table is not currently directly exposed to anon/authenticated by table grants. Do not enable RLS blindly or change the numbering function until the caller's intended authorization and clean-install migration path are reviewed.
- Supabase project advisors also report 83 authenticated-executable SECURITY DEFINER functions in the exposed public schema, plus an auth leaked-password-protection warning, two duplicate permissive SELECT-policy findings, and one RLS init-plan performance finding. These require function-by-function intent and authorization review; do not revoke all EXECUTE grants or rewrite policies in bulk because some RPCs are intentional business operations.
- Auth leaked-password protection is currently disabled. Enabling it is an Auth project setting change and remains pending separate approval.
- No production schema or Auth settings were changed during this inspection.

## Day 3–4 completion gate

Day 3–4 remains **in progress — not complete**. The green CI and Vercel deployment validate the latest branch checkpoint, not the outstanding identity migration. Required before completion:

1. Add a private, non-exposed company Admin grant registry with deny-by-default access and an auditable server-side grant/revocation path, using a CLI-generated migration and isolated replay.
2. Implement a Supabase-verified server-side Admin resolver; never trust `profiles.role`, user metadata, email matching, or browser flags.
3. Establish and independently verify the intended company-owned Supabase account UUID. No account is to be promoted by guesswork; no credentials or OTPs should be shared in chat.
4. Migrate Admin procedures to the new resolver and replace legacy integer actor IDs only where a verified identity link exists.
5. Keep remaining legacy procedures and Manus OAuth until every dependent route is migrated; then remove them with all-workspace regression coverage.
6. Validate sign-in, logout, token refresh/expiry, revoked grants, ordinary-user denial, and store/organization isolation for Customer, Retailer, Supplier and Company Admin.
7. Review exposed SECURITY DEFINER RPCs individually, harden the specific functions whose authorization is insufficient, and separately approve any Auth project setting changes.

## Company identity isolation implementation checkpoint — 2026-12-14

Read-only inspection of the live `lokli-dev` Auth signup triggers found that both the legacy and canonical profile handlers currently create a `public.profiles` row with the default `customer` role, and the wallet trigger creates a participant wallet for every new Auth user. The live database still has both profile triggers at this checkpoint. Therefore, merely creating a separate Auth user would still accidentally create participant-side records.

Branch-only implementation added:
- A private `private.company_admin_grants` registry keyed only by `auth.users.id`, with explicit company staff roles, permissions, grant status, grant reason, and revocation metadata.
- A private append-only company Admin audit table; browser roles cannot read or mutate either private table. The server service role is the only non-owner data principal with registry access.
- A self-only `public.get_lokli_company_admin_grant()` RPC that accepts no user ID argument and resolves only `auth.uid()`. Anonymous execution is revoked; authenticated callers can receive only their own grant.
- The canonical and legacy profile-creation trigger functions and the wallet-creation trigger now skip participant profile/wallet creation only when the server-managed `auth.users.raw_app_meta_data.lokli_identity_type` equals `company_staff`. Client-editable `raw_user_meta_data` is never trusted for this decision.
- A new `companyAdminProcedure` validates the verified Supabase UUID against the private grant response on every request, rejects lookup errors and malformed/unknown grants, and fails closed. `companyAdminPermissionProcedure(permission)` adds explicit delegated-permission checks; Super Admin is the only role that passes all permission gates.
- Added SQL and tRPC tests for private registry access, self-only grant lookup, server-marked staff trigger bypass, wallet bypass, ordinary-user denial, UUID mismatch, malformed grant denial, delegated permission denial/allow, and Super Admin access.
- The old legacy `adminProcedure` remains separate and unchanged until each legacy Admin endpoint is safely migrated; this avoids breaking existing backend consumers or silently mapping integer legacy identities to company UUIDs.

Important provisioning boundary:
- Do not create the company principal through ordinary public signup or the Supabase dashboard's normal user creation path unless its server-managed `app_metadata` is set before the Auth insert triggers execute. Otherwise the current participant profile/wallet triggers will create participant records.
- The eventual bootstrap must use a controlled server-side Supabase Admin API flow, set `app_metadata.lokli_identity_type = company_staff` at user creation, verify the resulting immutable UUID, then grant the company role through the audited server-only path.
- No real account was created, no grant row inserted, no live migration applied, and no service-role secret was read or changed.

The grant registry and resolver are branch-only and still require current CI completion. This is not Day 3–4 completion: company-owner UUID verification/bootstrap, actual Admin API migration, operational KPI/dispute/matrix modules, legacy route migration, and all-workspace authenticated E2E remain pending.


## Audited grant-management hardening — 2026-12-14

A follow-up security review identified that the initial registry migration granted direct INSERT/UPDATE to the Supabase service role. That would allow mutations which bypass the audit event table. The branch migration has now been tightened:

- The service role can read the private grant registry for trusted backend administration, but has no direct INSERT/UPDATE/DELETE privilege on it.
- The service role has no direct INSERT/UPDATE/DELETE privilege on the audit table. Audit writes are performed inside the grant/revoke database functions.
- Added `private.grant_company_admin(...)` and `private.revoke_company_admin(...)`, callable only by the service role. Both write before/after audit records as part of the same transaction.
- Granting requires the target Auth UUID to already have server-managed `raw_app_meta_data.lokli_identity_type = company_staff`. The RPC does not use email, phone, or user-editable metadata.
- First Super Admin bootstrap is allowed only once, only for the Super Admin role, and only while the private bootstrap latch is unused. The latch cannot be reset by the service role. This prevents revoking the last Super Admin from reopening first-user bootstrap.
- Subsequent grant/revoke operations require an active Super Admin actor UUID. The server application must derive this actor from its already-verified Company Admin session; it must never accept an arbitrary actor UUID from browser input.
- Revocation refuses to remove the last active Super Admin.
- Expanded SQL regression assertions cover the direct-DML denial, service-role-only RPC execution, audit integration, server-marked identity check, last-Super-Admin guard, and one-time bootstrap latch.

This is still branch-only. The SQL functions are not yet wired to an application server endpoint, and no service-role key was read, created, or changed. The first company-owned Auth identity has not been created. The account provisioning path must set trusted app metadata before Auth insert triggers run, then pass the resulting verified UUID to the one-time bootstrap function through a controlled backend-only operation.

The latest application authorization middleware still resolves grants on each request and denies missing/malformed grants. The legacy Admin API surface remains separate and unchanged. KPI targets, real dispute workflows, platform matrix UI, staff management UI, full route migration, and all-workspace authenticated E2E are not complete.


## Company Admin governance API and KPI target slice — 2026-12-14

A CLI-generated migration `20261214071646_lokli_company_admin_server_rpc.sql` adds the public PostgREST wrappers and protected governance read/write functions required by the application. The wrappers for grant/revoke remain service-role-only; browser sessions cannot invoke them.

### Implemented on the feature branch
- Public server-only grant/revoke wrappers delegate to the private audited grant/revoke functions. This addresses the fact that PostgREST normally exposes only configured API schemas and the original functions live in the private schema.
- Added private `company_kpi_targets` storage with RLS and no direct table grants to browser roles or service_role.
- Added caller-bound RPCs to list and upsert KPI targets. Each checks the active private Company Admin grant using `auth.uid()`; updates require `kpi.manage`, reads require `kpi.read` (Super Admin bypasses delegated permissions).
- KPI target mutations append before/after state to the private Company Admin audit log.
- Added staff-grant listing restricted to active `staff.manage` grants and audit-event listing restricted to active `audit.read` grants.
- Added tRPC endpoints for verified Company Admin access, KPI target list/save, staff list, and audit list. All use the verified Supabase session and permission middleware; no service-role key is used by these request-scoped endpoints.
- Replaced the former placeholder Company Central Admin screen with an authenticated dashboard view for KPI target setup, staff-grant visibility, and audit-event visibility. It explicitly labels KPI targets as targets only; live actual-versus-target data integration is still pending.
- Added UI access-boundary updates and router tests for delegated permissions.

### Important boundaries
- Grant/revoke RPC wrappers are not yet wired to an application service; the dashboard currently displays staff grants but does not create/revoke them.
- The first company-owned Supabase Auth identity has not been created. The server-marked company-staff identity must exist before the one-time bootstrap grant is possible.
- No disputes intake/case lifecycle or platform module matrix has been implemented yet.
- KPI actuals are not presented as if they were live. The current page stores targets only; metric source reconciliation and reporting remain a separate task.
- No live database migration, account creation, grant, secret/config change, PR merge, or deployment has occurred.
- CI for the latest application + migration head must pass before this new slice is considered verified.


## Latest Company Admin KPI/staff management validation — 2026-12-14

Latest source head: `ac73f791c3bba8ad7ec2df7f70e3b1b1cfb643f4`.

- Added a server-only Supabase service client which reads only `SUPABASE_SERVICE_ROLE_KEY`; it is imported only by the server Company Admin router and never by browser code.
- Added Company Admin staff grant and revoke tRPC mutations. They derive the actor UUID from the verified Supabase session, require the actor to be `super_admin`, and call the service-role-only PostgREST wrappers. The database function independently verifies the actor and target server-marked company staff identity, and writes audit events transactionally.
- Staff grants cannot create or promote a participant account. The target must already be a server-provisioned Auth identity with trusted `app_metadata.lokli_identity_type=company_staff`. No staff identity provisioning or first Super Admin bootstrap endpoint is yet enabled.
- Added UI controls to grant a delegated staff role to an existing verified company-staff UUID and revoke active staff grants with a required reason. Last active Super Admin protection remains in the database function.
- Fixed CI-discovered TypeScript errors by adding explicit verified-context guards in every Company Admin resolver. Missing auth/session/grant now fails closed.
- Added router tests for KPI read/write permissions, staff listing/audit permission checks, delegated role denial for grant/revoke, and missing server credential failure.
- Updated Company Central Admin UI tests for the authenticated dashboard and fail-closed participant access.
- GitHub Actions run #2590: **SUCCESS**. Type-check, all unit tests, production build, fresh local Supabase migration replay, and database security regression tests all passed.
- No live migration, company identity creation, staff grant, secret change, PR merge, or production deployment occurred. Vercel automatically produced a READY preview for code commit `ac73f791c3bba8ad7ec2df7f70e3b1b1cfb643f4` in project `lokli-ecommerce-mvp`; this is a preview, not production.

### Remaining Day 3–4 blockers
- First company-owned Supabase identity and one-time Super Admin bootstrap endpoint.
- Verified company identity email verification / secure first-login flow.
- Full dispute intake and case lifecycle; KPI actual metrics and source reconciliation; complete platform module/permission matrix.
- Migrate all remaining legacy protected procedures and workspace auth paths without guessing legacy user ID mappings.
- Authenticated E2E for Customer, Retailer, Supplier and Company Admin including session refresh/expiry, revocation and tenant isolation.
- Remove Manus OAuth only after all legacy API consumers have migrated and passed regression tests.


Vercel preview verification: deployment `dpl_GhANmiivYmSHHJ3UXMyR9qm1N4aT` is READY for the exact tested application commit `ac73f791c3bba8ad7ec2df7f70e3b1b1cfb643f4` in project `lokli-ecommerce-mvp`. No production target was set and no production deployment was performed.


## One-time first Super Admin invitation bootstrap — 2026-12-14

A secure branch-only bootstrap path has now been implemented.

### Flow
1. The server requires all of: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `LOKLI_COMPANY_ADMIN_BOOTSTRAP_EMAIL`, and a high-entropy `LOKLI_COMPANY_ADMIN_BOOTSTRAP_TOKEN` of at least 32 characters.
2. A public tRPC mutation accepts the bootstrap token and compares it in constant time. The configured company email is read only from server environment; the caller cannot choose a target email.
3. A service-role-only RPC prepares a private, one-time email allowlist, only while the bootstrap latch is unused and no active Super Admin exists.
4. Supabase Auth Admin `inviteUserByEmail` sends an invitation to the configured mailbox.
5. A `BEFORE INSERT` trigger on `auth.users` matches only the exact server-prepared company mailbox and sets trusted `raw_app_meta_data.lokli_identity_type=company_staff` before the existing profile and wallet AFTER INSERT triggers execute. No other public signup can claim this marker. A fresh, unused company mailbox is required.
6. The server verifies the returned Auth user's app metadata marker, then calls the audited one-time grant RPC with actor `null` to create the first Super Admin grant. The bootstrap latch is consumed in the same database transaction as the grant and audit event.

### Safety conditions
- The email is fixed in server environment and cannot be supplied by the caller.
- The bootstrap token is compared with a constant-time comparison and is never logged.
- The allowlist table is private, RLS-enabled, and has no direct DML grants to API roles.
- Only a server-role RPC can prepare the allowlist; only Auth Admin invitations can consume it.
- User-editable `raw_user_meta_data` is never consulted for company identity.
- If the invitation returns without the trusted marker, the endpoint refuses to grant Admin.
- The endpoint refuses an already-used bootstrap latch. The invitation target must be a fresh Auth email, not an existing participant account.
- After successful bootstrap, the owner should remove the bootstrap token and email environment variables from the deployment. The database latch remains consumed.

### Deployment prerequisites — not yet configured
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY` (server-only; never a VITE_ variable)
- `LOKLI_COMPANY_ADMIN_BOOTSTRAP_EMAIL` (official company-controlled mailbox)
- `LOKLI_COMPANY_ADMIN_BOOTSTRAP_TOKEN` (random secret, at least 32 characters)
- Optional `APP_BASE_URL`, which must already be in Supabase Auth's allowed redirect URLs.

No environment variables were changed and the bootstrap mutation has not been called. No account or grant was created. The branch migration must pass CI and be reconciled with live migration history before any live apply.


Bootstrap trigger implementation note: Supabase Auth's invite handler creates the Auth user through its normal insertion path, then sends the invitation. The database BEFORE INSERT trigger does not rely on `invited_at` being populated at insertion time; it uses only the pre-created exact-email allowlist. This avoids relying on an Auth internal field that may be set later in the invite transaction. The invitation response is checked for the marker before the first Super Admin grant is attempted.


## Bootstrap endpoint + UI and latest validation — 2026-12-14

Latest code commit: `b23746edf40ccbf70946ab1ebd0e72c8d8c871f1`.

- Added `companyAdmin.bootstrapFirstSuperAdmin`, a public but high-entropy-token-gated one-time tRPC mutation. The target email is read only from server environment; caller input cannot select a target.
- Added the signed-out first-time setup panel to `/company-admin`. It accepts only the one-time token, never asks for a password or OTP, and clears the token from component state after success.
- The backend prepares the exact-email allowlist, sends the Auth invitation, checks the returned trusted `app_metadata.lokli_identity_type` marker, then calls the audited bootstrap grant RPC.
- Auth insertion trigger uses only the server-prepared email allowlist. It does not depend on Auth's `invited_at` field being set before insertion, and it never trusts user-editable metadata.
- Added database integration assertions: allowlisted identity gets the marker before participant triggers; no participant profile/wallet is created for that identity; unallowlisted signup remains a normal participant.
- First CI run exposed two brittle test assertions about a mocked service-client call count. Removed those assertions while retaining explicit PRECONDITION_FAILED / FORBIDDEN outcome checks.
- Latest PR CI run #2627: **SUCCESS**. Type-check, 316 unit tests, production build, clean local Supabase migration replay, and database security regression tests all passed.
- No READY Vercel preview was found for this latest code commit. Earlier READY preview `dpl_GhANmiivYmSHHJ3UXMyR9qm1N4aT` remains tied to older code commit `ac73f791c3bba8ad7ec2df7f70e3b1b1cfb643f4`.
- No server environment variables were changed; no invitation or bootstrap call was made; no company identity or grant was created.

### Live Supabase advisor baseline (read-only, 2026-12-14)
- Security advisor: 4 anon-executable SECURITY DEFINER marketplace read RPCs. Their inspected definitions return only active retailer stores and published/available active catalogue rows; this is intentional public marketplace browsing and must not be blanket-revoked without a product decision.
- Security advisor: 83 authenticated-executable SECURITY DEFINER RPCs. A read-only definition scan found all 83 reference `auth.uid()`; this is a first-pass signal, not a substitute for per-function authorization review.
- Security advisor: 7 RLS-enabled tables without policies (INFO). Confirm whether they are intentionally backend-only by checking table grants and callers before changing policies.
- Security advisor: leaked-password protection is not enabled. This is an Auth setting and was not changed.
- Performance advisor: 132 foreign keys without covering indexes, 75 currently unused indexes, 2 multiple-permissive-policy findings, and 1 RLS initplan warning. Unused indexes must not be dropped without workload evidence.
- No advisor remediation was applied live.

### Current Day 3–4 blockers
- Configure the four server-side bootstrap environment values through an authorized owner-controlled process; then verify invitation delivery and first Super Admin sign-in.
- Build full dispute intake/case lifecycle across Customer, Retailer and Supplier.
- Integrate live KPI actuals and the full platform module/permission matrix.
- Migrate the remaining 23 legacy Admin-protected and 29 other legacy-protected procedures without inventing legacy user-ID mappings.
- Complete authenticated E2E across all four workspaces, then remove Manus OAuth only after every dependent route is migrated.
- Reconcile the connected live database migration history (latest recorded version observed: `20261210100922`) with the branch before any live migration apply.


## Platform-wide support and dispute management — 2026-12-14

### Shared participant intake
- Added `/support` as the shared Help & Disputes center, linked from Customer quick navigation, Retailer workspace navigation, and Supplier/Retailer bulk-buy workspace.
- Authenticated users can open a case as a personal Customer account or as an active Retailer/Supplier organization member.
- Case intake validates the participant identity and organization membership inside the database; browser-supplied user IDs or roles are not accepted.
- Customer order cards link to `/support` with a store-order reference. The database validates that the signed-in user is either the order's customer or an active member of the order's retailer organization before accepting the case.
- Participants can list only cases in which they are a claimant, named respondent, or active member of one of the involved organizations. Participant replies are appended to the case conversation.

### Company Central Admin queue
- Added `support.disputes.read` and `support.disputes.manage` permission checks.
- Company Admin can list and filter cases, read participant messages, assign active Company Admin staff, set status and priority, add internal notes, and send participant-visible messages.
- Resolving or closing a general platform case requires a written resolution note.
- Admin case changes and messages append to both the platform case event log and the Company Admin audit trail.
- Internal notes are hidden from participants. The case tables are private, RLS-enabled, and have no direct table privileges for anon, authenticated, or service_role.

### Existing Supplier invoice disputes
- The existing Supplier–Retailer invoice dispute workflow remains the financial source of truth.
- New and historical `supplier_invoice_disputes` rows are mirrored into the Company Admin queue, including supplier responses and retailer resolution notes.
- Company Admin can track and communicate on the mirrored case but cannot bypass invoice payment locks or alter the underlying financial settlement state. A mirrored case cannot be marked resolved/closed by Company Admin until the existing invoice workflow reaches `resolved_payable`.

### Database implementation
- CLI-generated migration: `20261214094928_lokli_platform_dispute_case_management.sql`.
- Regression suite: `supabase/tests/platform_dispute_case_management.test.sql` (27 assertions).
- No direct browser or service-role table writes; all access is through ownership-checked authenticated RPCs.
- The support page intentionally does not accept file attachments yet. Evidence upload requires a separate private Storage bucket and per-case ownership policy before it can be enabled.

### Latest validation
- Latest tested code commit: `9c3a52fdb2cbf4c1a0d65a2a2c28a94b16ac9bfb`.
- GitHub Actions PR run #2664: **SUCCESS**.
  - Type-check: passed.
  - Unit tests: passed.
  - Production build: passed.
  - All migrations replayed against a fresh isolated local Supabase database: passed.
  - All 17 SQL test files and 318 database assertions passed.
- Vercel project `lokli-ecommerce-mvp` has no deployment record for this exact code commit. No current-head preview or production deployment is claimed.
- No live Supabase migration was applied and no production secrets or Auth settings were changed.

### Still outside the verified Day 3–4 completion boundary
- Company-controlled first Admin invitation still needs authorized server environment configuration and successful sign-in verification.
- Live KPI actual-versus-target metrics and full module/permission matrix remain unfinished.
- The 23 legacy Admin-protected and 29 other legacy-protected procedures still need a safe verified-Supabase migration; no UUID-to-legacy-integer mapping is assumed.
- Authenticated E2E across Customer, Retailer, Supplier and Company Admin remains pending.
- Manus OAuth removal remains blocked until every legacy dependent route is migrated and regression-tested.
- The live migration history must be reconciled with the branch before any production migration is considered.


## Verified Supabase-to-legacy identity bridge — 2026-12-14

### Why this bridge exists
The remaining legacy routers still expect a MySQL `users.id` integer. There is no trustworthy UUID-to-integer mapping in the current data. Email, phone, display name, or user-editable metadata must never be used to infer one.

### Explicit dual-session linking
- Added private `legacy_identity_links` with one-to-one unique constraints on Supabase UUID and legacy MySQL integer ID.
- The mapping is immutable and has a separate append-only audit event table. Browser roles and service_role have no direct table access or DML.
- A self-only authenticated RPC returns the current Supabase user's own mapping; it accepts no user ID argument.
- A server-only service-role RPC creates the mapping. The server derives the Supabase UUID from the verified Supabase session and the MySQL integer ID from the independently verified existing legacy session. The browser cannot supply either ID.
- The link UI displays both verified account identities and requires explicit confirmation. It does not match by email/phone and refuses Company Staff identities.
- If a user has not verified the existing legacy account, the page asks them to complete that separate verification before linking. The legacy OAuth path remains transitional until all dependent APIs have been migrated.
- No identity links have been created and the server service-role credential has not been configured.

### Legacy route compatibility
- Added `db.getUserById` and a private-link resolver in `createContext`.
- For an unlinked user with a valid legacy cookie, existing legacy access remains unchanged.
- For a linked Supabase session, the private mapping is authoritative and the corresponding MySQL user row is loaded for existing protected procedures.
- A Company Staff Supabase identity never resolves to a participant MySQL user.
- If a mapping exists but its MySQL row cannot be loaded, the context fails closed.
- If the link lookup is temporarily unavailable, an independently verified legacy cookie continues to work; no identity is inferred.
- This bridge does not yet migrate the 23 legacy Admin-protected procedures to Company Admin grants, nor does it create MySQL compatibility identities for brand-new Supabase-only users. Those remain explicit migration tasks.

### Migration and tests
- CLI-generated migration: `20261214100102_lokli_legacy_identity_link_bridge.sql`.
- Regression suite: `supabase/tests/legacy_identity_link_bridge.test.sql` (15 assertions).
- Context tests cover mapping resolution, mapping precedence over a mismatched cookie, Company Staff separation, lookup failure fallback, and missing legacy-row fail-closed behavior.
- Auth router tests cover explicit dual-session linking, no caller-supplied IDs, missing legacy session, Company Staff denial, missing service credentials and duplicate-link conflicts.

### Latest CI validation
- Latest code commit: `b753928eda5a89f4acb28214857e8c9623a31e8e`.
- GitHub Actions push run #2707: **SUCCESS**.
  - Type-check: passed.
  - Unit tests: 53 test files, 337 tests passed.
  - Production build: passed.
  - Fresh isolated Supabase migration replay: passed.
  - All 18 SQL test files and 333 database assertions: passed.
- Vercel project `lokli-ecommerce-mvp` has no deployment record for this exact code commit; no current-head preview is claimed.
- No live Supabase migration, production secret change, account link, PR merge, or production deployment occurred.

### Remaining Day 3–4 blockers
- Company-controlled first Super Admin invitation and sign-in verification.
- Configure server-only Supabase service credentials and official company mailbox through an owner-controlled process.
- Link existing legacy users only after they verify both sessions; migrate new Supabase-only user paths without relying indefinitely on MySQL compatibility.
- Migrate the 23 legacy Admin-protected procedures to private Company Admin grants and audit controls.
- Finish live KPI actuals and the complete module/permission matrix.
- Complete authenticated E2E across Customer, Retailer, Supplier and Company Admin, including link/revocation and tenant-isolation tests.
- Remove Manus OAuth only after every remaining dependency is migrated and verified.
- Reconcile live Supabase migration history before any live apply.


## KPI actuals and delegated permission matrix — 2026-12-14

### Live KPI actuals
- Added CLI-generated migration `20261214100905_lokli_company_kpi_actuals.sql`.
- Added `public.get_lokli_company_kpi_actuals()`, an authenticated, active-grant-gated aggregate RPC. It returns no participant-level records.
- Supported live metric keys:
  - `orders.count`: non-cancelled orders created in the selected target period.
  - `gmv.inr`: non-cancelled order gross value in INR, derived from `grand_total_paise`; it is order value, not recognized/settled revenue.
  - `customers.active`: distinct customers with non-cancelled orders in the period.
  - `retailers.active` / `suppliers.active`: current active organization counts.
  - `disputes.open`: cases currently open, under review or awaiting response.
  - `disputes.resolved`: cases resolved during the target period.
  - `orders.delivered` / `orders.cancelled`: delivered/cancelled orders during the target period.
- Custom metric keys remain valid targets, but are explicitly returned as `not_supported` with a null actual; the UI never fabricates zero.
- Actual-to-target progress is shown only when target and actual units match. A unit mismatch is clearly shown instead of a misleading percentage.
- Actuals are calculated for the current partial target period, ending at query time.

### Delegated permission matrix
- Replaced free-text permission entry with selectable checkboxes for the permissions that currently have enforced APIs:
  - `staff.manage`
  - `audit.read`
  - `kpi.read`
  - `kpi.manage`
  - `support.disputes.read`
  - `support.disputes.manage`
- Finance settlement, catalogue governance, platform configuration and broad workspace-control permissions remain unavailable until their APIs and audit controls exist. They cannot be granted from the current UI.

### Latest validation
- Latest tested code commit: `0244aa40552935fe329687117cd2cdbc0f080c1a`.
- GitHub Actions PR run #2737: **SUCCESS**.
  - Type-check: passed.
  - Unit tests: 53 files, 340 tests passed.
  - Production build: passed.
  - Fresh isolated Supabase migration replay: passed.
  - All 19 SQL test files and 341 database assertions: passed.
- Vercel project `lokli-ecommerce-mvp` has no deployment record for this exact code commit; no current-head preview is claimed.
- Non-blocking CI warnings remain: Node 20 action deprecation, dependency `url.parse()/punycode` deprecations, pnpm ignored build-script notices, and the existing large client chunk warning. Build and tests still pass.
- No live migration, production secret change, identity link, PR merge or production deployment occurred.


## Owner bootstrap update — 2026-12-14

- Removed the `LOKLI_COMPANY_ADMIN_BOOTSTRAP_TOKEN` requirement from the first-Admin UI and server router.
- First setup prepares only the fixed `admin@lokli.com` address, then uses Supabase Auth signup and email verification.
- The Auth BEFORE INSERT trigger applies the server-managed `company_staff` marker only to the prepared mailbox.
- The first Super Admin claim is bound to the signed-in Auth UUID, exact email, non-null `email_confirmed_at`, server-managed metadata, and the private one-time bootstrap latch. It cannot accept a caller-supplied UUID or role.
- The database migration must be applied before the new UI flow can work. Supabase Auth email confirmation must be enabled for the project; otherwise an unverified signup may be auto-confirmed by project configuration. This setting must be checked before owner signup.
- Existing pre-created `admin@lokli.com` Auth accounts without the server-managed `company_staff` marker fail closed and require owner review; the flow does not silently promote an unrelated existing account.
- No live migration or first Admin grant was performed by this branch change.

## New first-owner verification flow — 2026-12-15

The previous fixed-mailbox bootstrap is superseded. The replacement flow uses the company's configured owner identity and accepts proof of control of **either** the configured email address or configured mobile number.

- Owner name, email and phone are stored only in `private.company_admin_bootstrap_owner`; no owner contact values or credentials are committed to source.
- A privileged one-time configuration function sets the owner record. It is callable only by the Supabase service role or trusted Postgres database operator; browser roles cannot read or change this private record.
- `/company-admin` requests an email OTP or SMS OTP through Supabase Auth. Email delivery requires the Supabase email template to render `{{ .Token }}`; SMS delivery requires an enabled SMS provider.
- After OTP verification, `public.claim_lokli_company_admin_bootstrap(text)` uses `auth.uid()`, checks Supabase's server-side email/phone confirmation timestamp against the private owner record, verifies the configured owner name, and atomically creates the first `super_admin` grant and audit event.
- The bootstrap latch and private owner record are consumed in the same transaction. Subsequent users cannot claim first-admin access. The browser cannot submit a user UUID, role, or permission list.
- The former fixed-email preparation function, claim function, and allowlist are removed by the new migration. Existing Auth identities and historical audit records are preserved; no user or historical record is deleted.
- The migration is branch-only and has not been applied to the live database. The private owner record is intentionally not populated yet. Do not activate the setup until the migration is reviewed/applied and the owner details are configured through a privileged channel.
- The readiness RPC returns only a boolean and blocks OTP delivery until the private owner record is configured. Mobile OTP cannot be considered operational until the Supabase SMS provider is configured and an end-to-end delivery test succeeds. Email OTP is the fallback, subject to the email template setting above.
- The earlier branch-only phone-only migration (which had an embedded owner phone value and a malformed E.164 check) and the now-obsolete wrapper migration were removed. Their design is superseded by the generic private owner record; no contact details remain hardcoded in the new migration.



## Current implementation checkpoint — 2026-12-15 (supersedes earlier owner-flow notes)

- The old fixed-email bootstrap path has been retired. The new one-time owner identity is stored only in `private.company_admin_bootstrap_owner`; owner PII is not committed to source or exposed to browser roles.
- Live Supabase migrations applied:
  - `20261215051331_lokli_company_admin_owner_verified_otp_bootstrap`
  - `20261215051822_lokli_company_admin_email_otp_only`
  - `20261215052041_lokli_company_admin_owner_email_match_guard`
- The private owner record is configured. The readiness check returns true; the owner email eligibility check returns true only for the configured email. No OTP has been sent and no first Super Admin grant has been created.
- **Email OTP only:** the UI uses `signInWithOtp({ email })` and `verifyOtp({ email, token, type: "email" })`. It checks both bootstrap readiness and configured-email eligibility before sending. The claim RPC requires `auth.users.email_confirmed_at` for the configured owner email.
- **Mobile OTP disabled:** no SMS option appears in the UI; the Auth insert trigger does not mark phone-only matches as company staff; the claim RPC does not accept `phone_confirmed_at`. Re-enable only after the SMS provider is configured and separately tested.
- The Supabase email template must render the six-digit OTP token using `{{ .Token }}`. The connected project actions do not expose Auth email-template settings, so this remains an external configuration verification item.
- The new UI and SQL tests assert email-only verification and reject OTP requests for a non-configured email.
- Latest branch commit: `813e2f1c6523f5fd51cbc875fc5ea4659bb470d5`. GitHub Actions push run #2966 passed type-check, unit tests, production build, clean-install migration replay and database security regression tests. PR run #2967 was still running at the time of this update.
- Retailer, Customer and Supplier application modules and workflows were not modified in this checkpoint.
- Day 3–4 remains **in progress**. The full Company Admin dashboard, KPI target/actual screens, delegated staff workflows, dispute queue and platform governance UI must be rebuilt and tested; they are not represented as complete.
- A separate Supabase security advisor finding reports RLS disabled on `private.lokli_document_counters`. Do not enable it blindly: review its authorized callers and policies first. This checkpoint did not alter that table.
