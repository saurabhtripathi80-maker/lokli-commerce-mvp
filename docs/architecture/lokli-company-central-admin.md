# Lokli Company Central Admin — Product and Security Architecture

Date: 2026-12-14
Status: Approved product direction; initial legacy-UI retirement and fail-closed Central Admin entry committed on feature branch; privileged backend implementation pending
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

## Identity and authorization architecture

- Supabase Auth provides the staff sign-in session.
- Platform Admin grants live in a private schema/table inaccessible to browser roles.
- The backend verifies the Supabase JWT and resolves an active grant server-side on every protected request.
- The grant is bound to the immutable Supabase Auth UUID, not email, phone, display name, or user-editable metadata.
- Grant provenance, actor, reason, creation time, revocation time, and approval record are stored.
- No browser service-role key. No client-side role is authoritative.
- No self-service Admin registration, self-promotion, or first-user auto-admin trigger.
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
