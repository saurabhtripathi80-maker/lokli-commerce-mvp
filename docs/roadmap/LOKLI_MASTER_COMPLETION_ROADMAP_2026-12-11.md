# LOKLI — Master Completion Roadmap
**Baseline date:** 2026-12-11  
**Purpose:** Single source of truth for finishing the Lokli MVP without duplicate development, unsafe database changes, or unsupported completion claims.

## 1. Product finish line

The first production milestone is a reliable local-mart commerce system with three controlled access surfaces:
- **Retailer:** store setup, catalogue, POS/billing, inventory, customer management, khata, order fulfilment, payments, delivery, suppliers and operational reports.
- **Customer:** nearby-store discovery, catalogue/search, cart/checkout, order status, substitutions, reorder and customer notifications.
- **Admin:** controlled platform operations, support and review tools.

A module is complete only when its UI, server/database behaviour, authorization, error handling and end-to-end acceptance test all work together. A migration existing in the database is not proof that a user-facing workflow is complete.

## 2. Verified baseline on 2026-12-11

### Git / CI
- Repository: `saurabhtripathi80-maker/lokli-commerce-mvp`.
- Integration candidate: `integration/production-readiness-2026-12-10`, commit `0628e649a7d98c3e9b6dedeb5c4c1cbaf7a9bb28`.
- PR #8 is **open, draft, not merged**. Its description reports a successful CI run with TypeScript, 45/45 app test files, production build, 201 migration replay and 80/80 PostgreSQL tests. Treat these as branch/CI evidence, not production acceptance.
- PR #9 is **open, draft, not merged** and contains the read-only migration lineage audit: `docs/architecture/LIVE_SUPABASE_MIGRATION_LINEAGE_AUDIT_2026-12-11.md`.
- No PR should be merged merely to make the dashboard look cleaner. Review dependencies and the target branch first.

### Supabase live project
- Project `lokli-dev` is currently `ACTIVE_HEALTHY`.
- Live migration history: 209 entries.
- Integration branch SQL migration files: 203.
- Version identifier comparison: 31 shared, 178 live-only, 172 repository-only.
- The live migration API includes both version and migration name. Exact version mismatch does **not** prove schema mismatch. Some names also appear to have been renamed or timestamped differently. A name match is a clue, not proof of equivalent SQL.
- Supabase advisor currently reports warnings including 4 anonymous-callable SECURITY DEFINER marketplace functions, 83 authenticated-callable SECURITY DEFINER functions, disabled leaked-password protection, one RLS init-plan performance finding and two multiple-permissive-policy findings. These require per-function/policy intent and authorization review; do not blanket-revoke or rewrite them.
- Prior PR #8 body contains an older migration comparison that says 170 repository-only versions. The latest audit calculation is 172. Use the latest direct comparison (203 files, 209 live, 31 shared) and update stale notes when reviewed.

### Architecture blockers already identified
- Customer/retailer paths use Supabase Auth/Postgres, while AdminHub and remaining tRPC routes still rely on legacy Manus JWT and Drizzle/MySQL.
- Frontend and Express backend deployment topology is not yet proven as one working production system; the Vercel backend entrypoint/API route issue remains open.
- Full customer-to-retailer E2E, payment/refund, inventory and delivery reconciliation, backup restore, monitoring and real-store UAT have not been evidenced as complete.

## 3. Completion gates and execution order

| ID | Workstream | Current status | Exit criteria |
|---|---|---|---|
| G0 | Single source of truth / branch consolidation | In progress | One approved integration base, dependency map, duplicate-work register, PR ownership and a single status ledger. |
| G1 | Database lineage and schema integrity | Blocked | Every live/repo migration accounted for by SQL effect; schema snapshot and backup/restore verified; clean staging replay and parity tests pass. |
| G2 | Identity, roles and tenant isolation | Partial / unverified end-to-end | One authoritative identity path; server verifies Supabase JWT; membership/store scope resolved server-side; customer, retailer, staff and admin authorization tests pass. |
| G3 | Backend and deployment topology | Blocked | API is deployed and reachable; frontend uses correct API origin; health checks, secrets, CORS, logs and rollback verified. |
| G4 | Retailer core workflows | Implemented in parts; UI/E2E status unknown | POS, catalogue, stock, orders, customers, khata, payments, delivery and supplier workflows pass real role-scoped acceptance tests. |
| G5 | Customer core workflows | Implemented in parts; UI/E2E status unknown | Discovery → cart → checkout → retailer acceptance → billing/substitution → delivery → customer confirmation works end-to-end. |
| G6 | Payments, notifications and integrations | Partial / unverified | Payment provider sandbox/live separation, webhook idempotency, refunds, COD, WhatsApp and notification failure recovery pass tests. |
| G7 | QA, security and performance | In progress / incomplete evidence | Unit, integration, RLS, tenant-isolation, API, browser/mobile E2E, load smoke and failure-recovery suites pass. Advisor findings are reviewed and dispositioned. |
| G8 | Pilot operations | Not yet accepted | Demo/live data separation, retailer onboarding, support process, backups, observability, incident/rollback runbook and pilot UAT signed off. |
| G9 | Production launch | Blocked by G1–G8 | Staged rollout, smoke tests, restore rehearsal, monitoring and explicit release approval. |
| G10 | Post-MVP expansion | Deferred | AI insights, advanced analytics, demand forecasts, multi-store/dark-store expansion only after core pilot metrics justify them. |

## 4. Work plan — do this in order

### Step 1 — Freeze scope and establish the canonical integration line
1. Keep PR #8 as the integration candidate until its complete diff and branch ancestry are reviewed.
2. Keep PR #9 as the migration audit evidence; do not merge it into an unreviewed base.
3. Map all open PRs/branches to unique changes, dependencies, duplicates and conflicts.
4. Select one canonical integration branch. New work must branch from it or from a specifically named task branch.
5. Do not delete old branches until their unique commits are accounted for.

### Step 2 — Reconcile the database safely
1. Export a fresh schema-only snapshot and migration history including names.
2. Retrieve the original SQL for every unmatched live entry from repository history, deployment artifacts or backups.
3. Compare SQL effects, not just timestamp or filename. Classify each as equivalent, missing, partially applied, superseded or conflicting.
4. Build a version-to-canonical-migration mapping and document all exceptions.
5. Build a clean staging database and replay the canonical migration set from zero.
6. Compare tables, columns, constraints, indexes, triggers, functions, grants, RLS policies and storage policies.
7. Run RLS/tenant isolation and business transaction tests.
8. Demonstrate backup restoration and prepare rollback.
9. Only then propose a live database change plan. Any live write requires explicit owner approval.

### Step 3 — Unify identity and backend ownership
1. Inventory every frontend route and server endpoint still using Manus OAuth/JWT, tRPC, Drizzle or MySQL.
2. Decide the supported production architecture: Supabase Auth/Postgres as the authoritative identity/data plane, or a documented transitional adapter with clear ownership.
3. Add server-side Supabase JWT verification and derive organization/store membership from trusted database records.
4. Migrate AdminHub and remaining protected tRPC routes without trusting client-supplied role/store IDs.
5. Test customer-vs-retailer, retailer-vs-retailer, staff permissions, admin access, suspended accounts and token expiry.
6. Remove legacy auth only after parity and rollback are proven.

### Step 4 — Make deployment real
1. Choose and document one supported frontend + API topology.
2. Verify production build, backend entrypoint, API health endpoint, environment variables, CORS and secrets.
3. Deploy preview and test the real deployed API, not only local CI.
4. Keep paid upgrades disabled unless a measured blocker requires one and the owner approves it.

### Step 5 — Close business workflow gaps
Run these complete workflows, not isolated screen checks:
- Retailer onboarding → create store → add products → receive stock → POS sale → payment/credit → customer ledger.
- Customer browse → cart → checkout → retailer accept/reject → unavailable-item substitution → bill → delivery assignment → OTP/proof → customer status.
- Supplier PO → dispatch → GRN → inventory batch/expiry → supplier invoice → payment/adjustment → statement reconciliation.
- Returns/refunds, COD, partial billing, failed delivery, cancelled order, duplicate webhook and retry/idempotency cases.

For each workflow, record UI route, API/RPC, database objects, role scope, happy path, negative path, automated test and manual acceptance evidence.

### Step 6 — Release hardening and pilot
- Resolve or formally accept each Supabase advisor finding with rationale and tests.
- Validate backup restoration, monitoring, logs, error alerts, rate limits and rollback.
- Test on representative Android devices and slow/mobile networks.
- Use seeded demo data separately from live retailer/customer data.
- Run a small controlled pilot with real marts before expanding zones.
- Capture daily operational metrics: active stores, catalogue availability, order acceptance, fulfilment, cancellation, delivery time, repeat orders, payment reconciliation and support incidents.

## 5. Anti-confusion operating rules

1. **One master thread:** this roadmap is the programme index; development chats must link to a task ID and must not independently redefine scope.
2. **One active implementation lane:** no two chats edit the same module, migration set or shared branch at the same time.
3. **One task = one branch/PR:** every task has a unique ID, owner, base branch, acceptance criteria and verification evidence.
4. **No duplicate feature work:** search existing routes, components, RPCs, migrations and open PRs before creating anything.
5. **No speculative cleanup:** remove code only after reference search, dependency analysis, tests and rollback consideration.
6. **No unsafe live DB actions:** no reset, blind replay, migration-history deletion, schema mutation or data cleanup without an approved plan and backup.
7. **No invented percentages:** report counts of passed/failed/unverified acceptance criteria. A feature is not “90% complete” based on files or screens alone.
8. **No silent scope expansion:** future AI, dark-store and advanced analytics work stays deferred until the core mart workflow passes.
9. **Free-first:** use existing/free infrastructure where feasible; ask before paid upgrades or commitments.
10. **Every “Go next” response:** state task ID, exact change made, files/commit/PR, tests run, results, remaining blockers and next task. If no code was changed, say so plainly.

## 6. Immediate next task

**TASK DB-01 — Migration semantic reconciliation inventory.**

The next safe action is to produce a complete machine-checkable inventory that pairs live migration version + name with repository migration version + filename + SQL hash where a candidate exists. First normalize timestamp prefixes in migration names and inspect branch history. Then classify uncertain pairs for manual SQL comparison. Do not alter the live database.

**Done means:** a reviewed mapping for all 209 live entries and all 203 repository files, explicit unmatched/duplicate list, source links, and no unresolved ambiguity hidden behind a simple filename match.

## 7. What “Lokli MVP complete” means

Lokli is MVP-complete only when:
- A new retailer can onboard and operate a store without developer intervention.
- A customer can place an order and receive it reliably.
- Retailer stock, billing, payment, khata and delivery records reconcile.
- No user can access another store's private data.
- Critical workflows survive retries, network failures and duplicate events.
- Production deployment, monitoring, backup restoration and rollback are demonstrated.
- A pilot retailer completes real transactions and signs off the workflow.

Until those acceptance criteria are evidenced, the product is **under development / not production-ready**, regardless of the number of modules or migrations already present.


## 8. Execution status update — 2026-12-11

### DB-01 progress
- Completed a normalized name-based inventory: 161 one-to-one candidate pairs, 4 ambiguous groups, 39 live-only names and 38 repository-only names.
- Recorded Git blob SHAs for candidate repository SQL files. These are repository-source hashes only; they are not hashes of SQL executed in live.
- Inspected additional historical branch snapshots. None of the sampled branch snapshots supplied a complete original-SQL source for the 39 live-only names.
- Read-only live catalog snapshot confirms selected organization/store, catalogue, cart, inventory, supplier, monthly-report and delivery tables/functions exist.
- Full semantic equivalence, full schema parity and clean rebuildability remain unproven.

### Security finding / remediation
- Identified a high-priority store-membership scope update gap from live RLS policy + authenticated table/column grants + trigger inspection.
- Confirmed the inspected app call sites use SELECT for membership reads and scoped RPCs for invitation acceptance and team management.
- Prepared a migration to revoke direct authenticated UPDATE on `public.store_memberships` and a pgTAP regression test.
- Draft PR #12: https://github.com/saurabhtripathi80-maker/lokli-commerce-mvp/pull/12
- PR #12 is awaiting isolated CI migration replay and database regression test results. It has not been merged or applied to live.

### CI and deployment observations
- PR #12 TypeScript check, application tests and production build passed in CI.
- Its isolated database job is still replaying the migration set; do not mark the database fix complete until replay and pgTAP finish.
- The Vercel preview check for this branch reports `No entrypoint found` for the `lokli-commerce-mvp` Express project. This is a pre-existing deployment-topology blocker, not a result of the SQL migration. Backend deployment architecture remains a separate release gate.
- Supabase Preview is skipped because preview branches are disabled in project integration settings. No setting was changed.

### Current next actions
1. Wait for PR #12 clean-database migration replay and pgTAP result.
2. If CI passes, inspect the final diff and staging compatibility before any merge decision.
3. Continue recovering original SQL for the 39 live-only migration names and manually inspect the 4 ambiguous groups.
4. Capture full policy expressions, function definitions and effective grants for the remaining sensitive tenant-scoped tables.
5. Keep all live database writes blocked until lineage, staging parity and backup/restore are proven.


### Latest CI result — 2026-12-11
- PR #12 GitHub Actions run `48711741910` completed with **success**.
- Application TypeScript check, application tests and production build passed.
- Isolated local Supabase started, all repository migrations replayed from an empty database, and database security regression tests passed.
- This validates the new migration against the repository's clean local migration chain. It does not validate the live project's divergent migration history or replace staging/UAT.
- PR #12 remains open/draft and has not been merged. No live database changes were made.
- Vercel preview for the Express project reports `No entrypoint found`; backend deployment topology remains a separate production blocker.

## 2026-12-11 follow-on security work — public marketplace stock privacy
- Live read-only audit confirmed that anonymous marketplace catalogue RPC v2 returned exact available stock quantities.
- The integration-branch customer marketplace displayed those exact counts and used them as a client-side add-to-cart cap. The authoritative `add_lokli_cart_item` RPC independently validates requested quantities against current stock.
- PR #13: https://github.com/saurabhtripathi80-maker/lokli-commerce-mvp/pull/13
  - Recreates public catalogue v2 without exact quantity output.
  - Customer UI now displays “In stock” and delegates quantity enforcement to the cart RPC.
  - Revokes anonymous execution on the legacy v1 catalogue RPC; authenticated legacy grant retained.
  - Adds pgTAP checks for result contract and grants.
  - Draft/open/unmerged. CI run 48712498957 was in progress at roadmap update time; verify final result before merge.
- Store address/postal-code outputs were retained because current customer UI uses them for store selection and locality/postal-code matching. This audit did not classify those fields as a confirmed defect.
- No live DB change, migration application, deployment or merge performed.


## Execution status refresh — 2026-12-11 10:05 IST

### Security PR status
- PR #12 (direct store-membership UPDATE restriction): draft/open/unmerged; CI run 48711741910 passed TypeScript, app tests/build, clean local migration replay and database security tests. Not applied to live.
- PR #13 (public marketplace stock quantity privacy): draft/open/unmerged; CI run 48713549379 passed after migration syntax correction. Staging/UAT remains outstanding. Not applied to live.
- PR #14 (delivery assignee membership revalidation): initial CI run 48713723695 passed TypeScript/app tests/build and clean migration replay, but database regression suite exposed 4 failures in the pre-existing commerce delivery test fixture/assertions. The new delivery-assignee regression test itself passed. Follow-up commit a3650a534f0bd49806774519c926e9e95d0fac71 adds an active owner membership fixture and aligns the expected authorization message. Awaiting rerun CI; do not mark PR #14 passed yet.

### Safety and release gate
- All three security PRs remain draft/open/unmerged.
- No live Supabase writes, migration application, project setting changes, deployment or paid service changes have been made.
- CI clean replay proves repository migration-chain compatibility only; it does not resolve live migration-lineage divergence or replace staging/UAT.
- Vercel Express backend entrypoint issue remains open.

### Next execution sequence
1. Verify PR #14 rerun and inspect any remaining test failures.
2. Run read-only authorization review for supplier invoice/payment, inventory adjustment/movement, organization ownership/invitation and delivery-proof storage paths.
3. Continue DB-01 semantic reconciliation; recover original SQL for live-only migrations from trusted history/artifacts and compare schema/function/policy effects.
4. Resolve Vercel backend deployment topology before production-readiness claims.


## Delivery proof authorization follow-up — 2026-12-11

Read-only live policy review found the private `delivery-proofs` bucket is configured non-public with a 5 MiB file limit and JPEG/PNG/WebP MIME allow-list. However, the assigned-user branches in the storage upload, read and delete policies checked the stored batch assignee identity without revalidating current active non-viewer store membership. Manager permission branches and customer read access are separate. This is a static authorization gap; no live storage access or mutation test was attempted.

PR #14 was extended to revalidate active, non-viewer membership in all three assigned-user storage policy branches and added pgTAP policy-definition assertions. The initial PR #14 test rerun failed before executing its 14 commerce assertions because the new test fixture inserted a store membership without its required parent organization membership. The fixture now creates the active owner organization membership first. Latest branch commit at this roadmap update: `12c44c0bec4c2dd2da78b5b94c1dfaed230befe7`. CI for that exact commit is not yet confirmed; an earlier run was still in progress against the prior fixture commit.

No live database, storage policy, bucket, deployment, or production setting has been changed. PR #14 remains draft/unmerged pending CI and staging/UAT.

## Execution refresh — 2026-12-11 (PR #14 and backend topology)

### PR #14 legacy delivery completion ordering
- Latest PR #14 commit: `d52b5441eb52d00a3daba75c76f6c53d152075e3`.
- Prior CI run `48715077119`: app type-check/tests/build passed and all repository migrations replayed from an empty local Supabase database. Three legacy delivery assertions failed because the legacy completion RPC changed the order to `delivered` before marking billed lines `fulfilled`, while the database guard requires fulfilled accepted lines before the order status transition.
- The new membership security assertions passed in that run.
- Corrected the migration function ordering in the PR branch: billed order items are fulfilled before the parent order is marked delivered. The test guard was not weakened and no fixture assertion was removed.
- CI run `48715481314` is now running against the fix. App type-check and tests have passed; production build and the isolated DB replay/security-test job are still in progress. Do not mark PR #14 passed until both jobs complete successfully.

### Vercel / Express topology — source audit
- Repository `package.json` builds the frontend with Vite and bundles the Express listener into `dist/index.js`; the server entrypoint calls `server.listen(...)` and does not export a Vercel request handler.
- Current `vercel.json` rewrites every route to `/index.html`, so it does not route API requests to the Express server.
- This source layout explains why treating the repository as a static Vite SPA does not provide the existing Express/tRPC/OAuth/storage-proxy backend. Prior Vercel preview reported `No entrypoint found`; the latest Vercel status checks currently report a build-rate-limit failure, which is a separate platform quota/status and is not evidence that the code fix failed.
- No Vercel project settings, deployment, secrets, or paid plan were changed. The connected Railway account currently exposes no projects, so there is no existing Railway service to validate or reuse.
- Architecture decision remains open: either (A) extract an Express-compatible serverless handler and route API paths to it on Vercel, or (B) host the persistent Express API separately and configure the frontend to call it with verified CORS/auth/session behaviour. Do not choose or deploy either path until client API base URLs, OAuth callback URLs, storage proxy usage, environment variables and hosting constraints have been mapped.

### Safety
- PR #14 remains draft/open/unmerged. No live database mutation, migration application, deployment, Vercel setting change, or paid service change was made.
- PR #12 and #13 remain draft/open/unmerged; their previously reported CI passes still require staging/UAT.

### PR #14 CI closed — 2026-12-11
- Run `48715481314` completed **successfully** against commit `d52b5441eb52d00a3daba75c76f6c53d152075e3`.
- Both jobs passed: TypeScript/app tests/production build, and isolated Supabase migration replay/database security tests.
- The three delivery failures from run `48715077119` were resolved by restoring the legacy completion sequence: fulfil billed lines before updating the parent order to delivered. The database trigger and its assertions remain intact.
- PR #14 description now records the exact successful run and remaining staging/UAT gates. PR #14 is still draft/open/unmerged.

### Vercel account/project topology confirmed — 2026-12-11
- The account has two Vercel projects linked to the same GitHub repository:
  - `lokli-commerce-mvp` (`prj_VnQiTw0HepWWJf5MNNEArHaX9P9c`), framework `express`.
  - `lokli-ecommerce-mvp` (`prj_doiq5V8v7q66QzjaP7es04kFb5Pw`), framework `vite`.
- Recent `lokli-ecommerce-mvp` preview deployments for the security branches reached READY, showing the frontend Vite project can build those commits.
- Recent `lokli-commerce-mvp` builds fail with the explicit Vercel Express error `No entrypoint found`: Vercel searched root `app/index/server` and `src/app/index/server` entrypoints, while this repository only has `server/_core/index.ts`. Its build command emits `dist/index.js`, but Vercel's framework entrypoint discovery does not treat that nested file as the app export.
- Current Vercel project framework is already `express`; do not change project framework or paid plan to work around this. The proper code fix is to expose a default-exported Express app at a supported entrypoint and keep the local Node listener separate. Before implementing, confirm whether the frontend project should proxy API/auth/storage paths to the Express project (recommended to preserve same-origin browser calls and cookie behaviour) or whether a unified deployment is intended.
- The frontend's current tRPC client calls same-origin `/api/trpc` with `credentials: include`; OAuth callback is `/api/oauth/callback`; storage proxy path is `/manus-storage/*`. Any split must preserve these paths or deliberately migrate and test cookie, redirect, CORS and OAuth callback behaviour.
- Vercel Express project currently has SSO protection enabled for previews; this is a preview-access constraint, not the entrypoint build error. No Vercel settings or deployments were modified by this audit.

### Vercel Express entrypoint remediation PR opened — 2026-12-11
- PR #15: https://github.com/saurabhtripathi80-maker/lokli-commerce-mvp/pull/15
- Branch: `fix/vercel-express-entrypoint-2026-12-11`; draft/open/unmerged.
- Extracts Express route setup into a listener-free app factory, keeps the existing Node listener for local/self-hosted execution, adds a root default-exported Express entrypoint for Vercel, resolves built SPA files from the project root, includes `dist/public/**` in the function bundle and removes the catch-all rewrite that would divert API requests to the SPA HTML.
- Preserves same-origin `/api/trpc`, `/api/oauth/callback`, `/manus-storage/*` and SPA fallback paths.
- GitHub Actions run `48716082452` is running. Vercel preview checks currently report `build-rate-limit` for both linked projects, so the Vercel preview build cannot yet be treated as a code pass/fail. No Vercel project settings or paid plan changed.
- PR #15 requires successful GitHub CI, a Vercel build that recognizes the root Express entrypoint, confirmation that static assets are bundled, and route smoke tests before merge.

### PR #15 CI refresh
- Added root `index.ts` to the repository TypeScript `include` list so the new Vercel entrypoint is type-checked rather than silently excluded.
- Earlier run `48716082452` was cancelled after the follow-up TypeScript-scope commit; do not count it as a pass.
- New run `48716168403` is pending against the latest PR #15 head `f64dbc96faa861a4604af5f3382f7c31aaaec45b`.
- Vercel build checks for the linked projects still report the account's `build-rate-limit` status. No paid-plan change or Vercel project setting change was made.


## Execution refresh — 2026-12-11 11:01 IST

### PR #14 — delivery authorization hardening
- Latest head: `d52b5441eb52d00a3daba75c76f6c53d152075e3`.
- CI run `48715481314` completed successfully.
- Both jobs passed: TypeScript/application tests/production build, plus isolated Supabase startup, full repository migration replay from an empty database and database security regression tests.
- Legacy delivery completion ordering is item-first: billed order lines are fulfilled before the parent order status changes to delivered. Existing database guard remains in place.
- PR #14 remains draft/open/unmerged. Staging/UAT and live migration-lineage compatibility are not yet verified.

### PR #15 — Vercel Express entrypoint
- Latest head: `f64dbc96faa861a4604af5f3382f7c31aaaec45b`.
- CI run `48716168403` completed successfully.
- Both jobs passed: TypeScript/application tests/production build, and isolated Supabase migration replay/database security regression tests.
- Source inspection confirms the new root `index.ts` default-exports a listener-free Express app; local Node startup remains in `server/_core/index.ts`. The app factory registers tRPC, OAuth callback and storage proxy routes and serves the built SPA when configured.
- `vercel.json` includes `dist/public/**` in the function bundle and no longer rewrites every request to `/index.html`.
- TypeScript includes the root entrypoint.
- **Not yet verified:** Vercel platform build/entrypoint detection, actual function runtime, static asset availability, API/OAuth/storage route behaviour, preview protection/access and production limits. GitHub CI is not a substitute for deployed smoke tests.
- PR #15 remains draft/open/unmerged. No Vercel settings, deployments, paid plan or secrets were changed.

### PR inventory snapshot
- PR #11 roadmap, #12 membership UPDATE restriction, #13 marketplace stock privacy, #14 delivery authorization, and #15 Vercel entrypoint are all open, draft and unmerged at this snapshot.
- PR #12/#13/#14/#15 have reported successful GitHub CI. PR #12/#13/#14 still need staging/UAT; PR #15 additionally needs real Vercel preview/runtime verification.
- No live Supabase writes or migrations, production deployment, PR merge or paid service commitment was made.

### Next execution task
**TASK DEPLOY-02 — verify API/frontend deployment contract.**
- Trace every frontend API base URL and same-origin call, OAuth redirect/callback configuration, storage proxy dependency, cookie/session behaviour, CORS policy and required environment variable.
- Compare the contract against both linked Vercel projects and decide whether the frontend must proxy to the Express project or both surfaces should be deployed together.
- Add automated request-level tests for the root Express entrypoint and SPA/static fallback where practical.
- Do not alter Vercel project settings or deploy until the routing/auth contract is evidenced and owner approval is obtained.


## DEPLOY-02 source-contract findings — 2026-12-11

Read-only source trace on PR #15 head confirms the frontend/backend contract is currently same-origin:

- tRPC browser client targets relative `/api/trpc` and uses `credentials: "include"`.
- OAuth login builds its callback URI from `window.location.origin + /api/oauth/callback`; the callback is implemented in the Express backend and sets an HTTP-only session cookie.
- Storage proxy is called under same-origin `/manus-storage/*`.
- The legacy OAuth session cookie is host-only (no Domain attribute), path `/`, `SameSite=None`, and Secure when the request is HTTPS.
- The Supabase browser client independently uses `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`; the latter is a publishable client key, not a server secret.
- Legacy Express runtime also reads `VITE_APP_ID`, `JWT_SECRET`, `DATABASE_URL`, `OAUTH_SERVER_URL`, `OWNER_OPEN_ID`, `BUILT_IN_FORGE_API_URL` and `BUILT_IN_FORGE_API_KEY`. These are backend runtime inputs; secret values must not be exposed in Vite client bundles.

### Deployment implication
A direct browser call from the Vite project to a separate Express hostname is not a safe drop-in replacement: it changes the origin for tRPC, OAuth callback and storage proxy, and the host-only session cookie will belong to the backend hostname. CORS alone does not preserve the current same-origin contract.

A frontend-origin reverse proxy for `/api/*` and `/manus-storage/*` to the Express service is the likely split-deployment pattern, but it is **not yet approved or implemented**. It must be validated against both Vercel projects' root directory/build settings, preview SSO, OAuth allowed redirect URIs, cookie forwarding and environment configuration.

### Newly identified configuration risk
Both Vercel projects are linked to the same repository and therefore read the same root `vercel.json` unless their project root directories differ. Removing the former catch-all SPA rewrite fixes API interception for the Express project, but may affect frontend deep-link fallback if the Vite project depends on that rewrite. The two projects' root-directory and output-directory settings must be inspected before finalizing shared routing. Do not assume a single root config behaves correctly for both projects.

### DEPLOY-02 status
- Source contract traced for tRPC, OAuth callback/session cookie, storage proxy and Supabase browser configuration.
- Vercel project root-directory, build/output settings, environment-variable presence, OAuth allow-list and preview protection are not yet verified.
- No environment values or secrets were read or changed. No Vercel settings, deployment, database, or paid plan changed.
- Next safe action: read-only inspect both Vercel project configurations and existing deployment metadata; then design an explicit same-origin routing solution and request-level tests before changing code.


## DEPLOY-02 Vercel account verification — 2026-12-11

Read-only Vercel account inspection added these release blockers:

- Team plan observed: Hobby. No plan change or paid action taken.
- Backend project `lokli-commerce-mvp` is configured as Express. Its latest deployment record is ERROR, but that deployment was built from the roadmap documentation branch commit `0f50cbcc`, not PR #15's code branch. Its build log still reports `No entrypoint found`; this is not a valid test of PR #15.
- No Vercel deployment record exists for branch `fix/vercel-express-entrypoint-2026-12-11` in either linked project at inspection time. Therefore PR #15 has not yet received an actual Vercel branch deployment.
- Frontend project `lokli-ecommerce-mvp` successfully reached READY on the latest docs branch commit. This only confirms that this Vite build can deploy; it does not prove the same-origin API routes work.
- Backend project's environment-variable listing is empty (no visible variables and no hidden production variables reported). The Express runtime requires configuration including `JWT_SECRET`, `DATABASE_URL`, `OAUTH_SERVER_URL`, `VITE_APP_ID`, `OWNER_OPEN_ID`, `BUILT_IN_FORGE_API_URL` and `BUILT_IN_FORGE_API_KEY`. The project cannot serve authenticated legacy tRPC/OAuth/storage-proxy traffic correctly until the intended values are configured securely.
- Frontend project's visible Supabase environment entries are preview-only and branch-scoped to `feature/supabase-auth-foundation`; no production-target Supabase variables were visible in the listing. Do not infer or expose their encrypted values. Current PR #15/docs branch preview therefore does not have evidence of the required `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` configuration.
- No environment variable values were decrypted, copied, added, or changed. No deployment was manually triggered.

### Revised DEPLOY-02 exit criteria
1. Confirm the Vercel projects' Git branch deployment rules and root-directory/build settings.
2. Owner configures required backend secrets and the correct frontend public variables for the intended preview/production targets, using Vercel's secure settings (never Git).
3. Resolve the same-origin proxy contract for `/api/trpc`, `/api/oauth/callback` and `/manus-storage/*`, including host-only cookie forwarding and OAuth redirect allow-list.
4. Deploy the PR #15 branch to the Express project and verify the root entrypoint is detected.
5. Verify frontend deep-link fallback independently; do not assume the shared root `vercel.json` is correct for both linked projects.
6. Run protected-preview smoke tests for API response, login callback, cookie round-trip, storage proxy, and customer/retailer routes.

**Status:** GitHub CI is green, but Vercel deployment/runtime is still blocked by missing backend environment configuration and no PR #15 branch deployment. No production readiness claim is allowed.


## DEPLOY-03 — entrypoint/runtime compatibility review — 2026-12-11

- Vercel's current Express documentation explicitly supports a default-exported Express app as the deployment entrypoint. PR #15's root `index.ts` follows that documented pattern and does not call `listen()`.
- Vercel's current Node.js version documentation includes `26.x` as a valid `engines.node` example. The account's Node `26.x` setting is therefore **not** classified as a blocker based on current documentation. (The Vercel connector's project-update schema omits 26.x, so do not change this setting through that interface.)
- Both linked projects report SSO protection enabled for all non-custom domains. Preview smoke testing must therefore use an authorized preview-access method; do not disable protection to simplify testing.
- Project metadata exposes two separate Vercel projects (Express backend and Vite frontend), but the available account API response does not expose root directory, build/install commands, output directory or Git production branch settings. Those settings remain unverified; no inference is made from project names/framework alone.
- The backend project still has no configured runtime env vars visible in the read-only listing; the frontend's required Supabase public variables were only observed on a different branch-scoped preview target. This remains the primary configuration blocker.
- Official platform references reviewed: Vercel Express backend documentation (default-exported app) and Vercel Node.js version documentation (26.x). GitHub CI does not replace a platform deployment.
- No project setting, environment variable, deployment, domain, protection policy, database or paid plan was changed.

### DEPLOY-03 next acceptance sequence
1. Owner confirms the correct backend environment values and supplies/configures them securely in Vercel (never commit secrets).
2. Confirm each project's root directory, build/install/output settings and production branch in the Vercel dashboard/API.
3. With explicit owner approval, trigger a **preview-only** backend deployment from PR #15 branch, not production.
4. Inspect build output and run protected-preview health/API smoke tests.
5. Implement/verify frontend same-origin forwarding only after project root/routing settings are known.
6. Keep both projects' preview protections enabled and validate OAuth callback allow-list and cookie behaviour without exposing credentials.


## SEC-INV-01 — supplier payments and inventory write-path review — 2026-12-11

Read-only live catalog/function inspection completed for supplier invoice/payment, purchase receipts/orders, inventory balance/batches and inventory movement.

### Confirmed controls
- Supplier invoice, invoice-line and payment tables have RLS enabled and authenticated SELECT only in the observed grants; no direct authenticated INSERT/UPDATE/DELETE grant was observed.
- Supplier payment writes route through `public.record_lokli_supplier_invoice_payment` to a private SECURITY DEFINER function with an empty search_path.
- Payment authorization uses `private.is_lokli_org_member(buyer_organization_id,'retailer')`; live helper definition restricts this to active retailer organization owner/admin/manager memberships.
- Payment function locks the invoice row, requires an idempotency key, rejects cross-invoice key reuse, positive amounts only, supported payment methods, non-future dates, UPI/bank reference for electronic transfer, reviewed invoice states, open disputes/pending credit notes, and payments above the balance after applied/issued adjustments.
- Supplier invoice/payment read policies use the purchase-order party predicate. The predicate grants read to active supplier owner/admin/manager, active buyer retailer owner/admin/manager, or a buyer-store user with inventory.read permission.
- Inventory balance and movement tables have RLS enabled and authenticated SELECT only in the observed grants; no direct client write privilege was observed.
- Inventory movement write path is SECURITY DEFINER with empty search_path and validates active retailer/store, role-specific permissions, movement type, positive/negative quantity semantics, precision, stock/reservation non-negativity and row-locks the inventory balance before applying changes.
- Inventory history reads are restricted to `inventory.history.read`; inventory batch and balance reads use `inventory.read`.

### Finding status
- No confirmed authorization defect found in the reviewed supplier-payment or inventory-movement write paths during this static review.
- This is not a runtime exploit test or a complete audit of all purchase/inventory RPCs. Continue with goods-receipt, purchase-order state transitions, inventory batch consumption/expiry and role matrix regression tests.
- No live data was modified; all SQL was read-only catalog/function inspection.

### Next security audit
**SEC-INV-02 — purchase receipt and inventory batch transitions.**
Review RPC ownership, quantity reconciliation, replay/idempotency, cross-store references, expiry/damage adjustment, batch consumption, and active membership at execution time. Add isolated pgTAP coverage only after source definitions and existing tests are traced.


## SEC-INV-02 — purchase invoice GRN idempotency defect and remediation — 2026-12-11

### Finding
- Live read-only function inspection confirmed `public.convert_lokli_purchase_invoice_to_grn(uuid,uuid)` checks for an existing idempotency key but does not compare the existing GRN's `intake_id` with the requested `p_intake_id`.
- A reused key on another approved intake can return the earlier GRN identifier instead of rejecting the mismatched request. No exploit was attempted and no live data was changed.
- The current repository migration chain contains the same unscoped idempotency branch; the issue is not only a live/repository drift concern.

### Remediation PR #16
- URL: https://github.com/saurabhtripathi80-maker/lokli-commerce-mvp/pull/16
- Branch: `security/purchase-invoice-grn-idempotency-scope-2026-12-11`
- Head: `194c7388b2fbf13c8c85389b0bbb253c0593303e`
- Draft/open/unmerged.
- Adds transaction advisory locking on the idempotency key to serialize cross-intake reuse.
- Binds any existing key to the same intake; mismatched intake reuse raises a controlled invalid-argument error.
- Preserves idempotent same-intake retry and existing authorization/GRN workflow.
- Adds a pgTAP source-contract regression test for serialization, intake binding and mismatch rejection.
- GitHub Actions run `48722388162` completed successfully: TypeScript/app tests/build passed, isolated Supabase started, every repository migration replayed from an empty database, and database security regression tests passed. This is clean-replay CI only; it does not validate live divergent history or staging/UAT. PR remains draft/open/unmerged.

### Next verification
1. Confirm PR #16 CI is triggered; if not, inspect repository workflow triggers without changing them.
2. Run full clean migration replay and pgTAP suite.
3. Review the function diff for accidental changes to the financial/GST and inventory batch logic.
4. Continue auditing `private.receive_lokli_purchase_order`, `private.dispatch_lokli_purchase_order`, receipt idempotency and batch consumption.
5. Keep the PR draft/unmerged until CI and staging/UAT pass.


## SEC-INV-02 — purchase receipt idempotency and batch transition review — 2026-12-11

### Verified controls
- Live `private.receive_lokli_purchase_order` and `private.dispatch_lokli_purchase_order` are SECURITY DEFINER private functions with empty search_path; public wrappers are SECURITY INVOKER.
- Authenticated execute is granted; anon execute is not.
- Dispatch locks the purchase-order row, revalidates active supplier-organisation membership, restricts state transitions, locks PO item rows, and rejects dispatch quantities above ordered quantity.
- Receipt locks the purchase-order row, checks that the destination store belongs to the buyer organisation, revalidates store-level `inventory.adjust` permission, restricts PO state, locks dispatch-item rows, and prevents received quantity exceeding dispatched quantity.
- Accepted receipt quantities must reconcile exactly to batch/lot quantities; expired lots cannot be accepted into saleable inventory; damaged quantity is stored separately.
- Inventory movement trigger uses FEFO batch consumption, locks selected batch rows, excludes expired batches from sale/fulfilment, and separately guards sale/reservation against expired stock. Expiry write-off cannot exceed expired batch quantity.
- Receipt idempotency key is unique per purchase order; PO row locking serializes receipt calls for the same PO.

### Finding requiring remediation
- The live receipt function's duplicate-key branch selects an existing receipt by `purchase_order_id + idempotency_key` and returns its ID without verifying that its `store_id` matches the current `p_store_id`.
- Because one buyer organisation can have multiple stores, a user authorized for Store B may replay a key previously used for Store A on the same PO and receive Store A's GRN identifier. The call does not mutate data, but this is an avoidable cross-store reference disclosure and violates store-scoped idempotency.
- No replay was attempted and no live data was changed. The repository's original procurement migration also contains this unscoped return path; the live function has later lot-tracking additions, so remediation must preserve the current complete function body.
- Remediation is committed in draft PR #17: https://github.com/saurabhtripathi80-maker/lokli-commerce-mvp/pull/17
- New migration preserves the current live receipt function body, including batch/lot tracking, but selects the existing receipt `store_id` and rejects cross-store idempotency reuse with SQLSTATE `22023` before returning the GRN ID.
- Adds four pgTAP source-contract assertions for reading the original store, same-store binding, mismatch rejection, and retry ordering after full receipt.
- PR #17 latest head: `36e15e04c4b50394173d97319a6ff84ed3b0e1df`. First GitHub Actions run `48724721547` passed TypeScript/app tests/build but failed starting clean migration replay because the new CREATE FUNCTION statement lacked a terminating semicolon. This syntax issue is fixed in the latest commit; fresh clean-replay CI is pending. Both Vercel status checks fail due the existing build-rate limit and are not app/database test results.
- Keep PR draft/unmerged until GitHub Actions clean migration replay, database tests, and staging/UAT validation pass.

### SEC-INV-02 status
- Dispatch and inventory batch transitions: reviewed statically; no additional confirmed authorization defect in the examined paths.
- Receipt idempotency store binding: confirmed defect; remediation committed in PR #17, CI pending.
- No production/live migration applied; no PR merged.


## PR #17 — store-scoped purchase receipt idempotency — 2026-12-11
- URL: https://github.com/saurabhtripathi80-maker/lokli-commerce-mvp/pull/17
- Branch: `security/receipt-idempotency-store-scope-2026-12-11`
- Head: `5e78c5f08bc5158b9cef5f42dc33e66b560d9732`
- Draft/open/unmerged. Two files: migration and pgTAP source-contract test.
- Migration is based on the current live function definition, not the older baseline migration, preserving lot tracking, expiry validation, and inventory posting.
- It checks the original receipt store on duplicate-key retry and rejects mismatched store IDs before returning a receipt reference.
- Workflow configuration includes pull_request targeting integration branches. Initial run `48724721547` failed at the new migration statement terminator; latest commit adds the missing semicolon. Re-run clean migration replay before considering PR validated.
- Vercel checks remain build-rate-limit failures; no plan upgrade or settings change.


## Staging and verification status refresh — 2026-12-11

### PR #17 latest CI
- Latest head `36e15e04c4b50394173d97319a6ff84ed3b0e1df`; GitHub Actions run `48724912218` completed successfully.
- TypeScript, application tests, production build, isolated Supabase startup, full clean migration replay and database security regression tests all passed.
- The previous SQL terminator failure is fixed. PR #17 remains draft/open/unmerged; no live migration applied.

### Environment inventory / staging evidence
- Read-only Supabase account listing currently exposes exactly one project: `lokli-dev` (`bfjbotflpnpaxqdobjwv`), status `ACTIVE_HEALTHY`, region `ap-south-1`. No separate staging Supabase project is visible.
- Current `lokli-dev` migration history is present (the earlier direct inventory counted 209 applied entries). This is development environment evidence, not staging parity.
- Vercel account listing exposes two projects only: `lokli-commerce-mvp` (Express) and `lokli-ecommerce-mvp` (Vite). A branch-filtered deployment lookup for PR #15 branch `fix/vercel-express-entrypoint-2026-12-11` returned zero deployments in both projects.
- Therefore staging end-to-end verification is **not run / not evidenced**. No staged deployment URL, staging DB, preview API health result, browser E2E result, or UAT sign-off is currently available.
- No staging project was created and no deployment or configuration change was made.

### Read-only Supabase advisor recheck
- Critical findings: 0.
- Warning-level findings include 4 anon-executable SECURITY DEFINER marketplace RPCs, 83 authenticated-executable SECURITY DEFINER RPCs, leaked-password protection disabled, one RLS init-plan warning, and two multiple-permissive-policy warnings.
- Targeted privilege/function inspection confirms the 4 anonymous marketplace RPCs are the store catalogue v1/v2 and store directory v1/v2. They appear to support public customer discovery, so do **not** blanket-revoke anonymous access without a public-customer access decision.
- Confirmed data-minimization issue remains: live catalogue v1 and v2 definitions still return exact `available_quantity`; the v2 RPC is still anon-executable. Existing draft PR #13 contains the intended v2 quantity removal, customer UI change to “In stock”, and v1 anon grant revocation. PR #13 has green clean-replay CI but remains unmerged/unapplied; therefore the live development database still shows the pre-fix contract.
- No critical advisor finding was returned. Warning findings require intent review; SECURITY DEFINER alone is not proof of a vulnerability.

### Release gate / next actions
1. Keep PRs #12–#17 draft/unmerged until dependency order and migration-lineage plan are approved.
2. Establish a dedicated isolated staging Supabase project and matching preview deployment only after owner approval; never point staging at production data.
3. Resolve DB-01 live/repository migration semantic reconciliation before applying the accumulated migration set to any shared environment.
4. Run PR #13 customer browse/search/product-card/add-to-cart tests; verify no exact stock count is returned publicly.
5. Run PR #12 membership mutation, PR #14 delivery membership/proof, PR #16 invoice-intake idempotency, and PR #17 receipt store-idempotency UAT scenarios.
6. Resolve Vercel project env/routing blockers; PR #15 currently has no branch deployment in either linked project.
7. Record staging build SHA, migration set, test results, test account roles, and rollback evidence before any merge/release decision.

**Current staging score:** 0 verified staging deployments / 0 staging E2E suites / 0 UAT sign-offs evidenced. This is an evidence count, not a product-completion percentage.


## SEC-INV-03 — batch provenance bypass in generic inventory inward — 2026-12-11

### Finding
- Read-only live inspection confirmed `public.record_lokli_inventory_movement` is an authenticated SECURITY DEFINER RPC that accepts `movement_type='inward'` with arbitrary reference values and no matching `inventory_batches` row.
- The retailer inventory UI uses `record_lokli_inventory_batch_inward_with_cost` for manual inward. Supplier GRN and purchase-invoice conversion also create batch rows before calling the generic movement RPC. The generic RPC itself did not enforce that contract.
- A user with store `inventory.adjust` permission could therefore call the exposed generic RPC directly and increase saleable on-hand stock without batch, expiry or cost provenance.
- The live function has empty search_path and store-role checks; the finding is a stock-integrity/batch-provenance bypass, not an anonymous-access finding. No exploit or live write was attempted.

### Remediation PR #18
- URL: https://github.com/saurabhtripathi80-maker/lokli-commerce-mvp/pull/18
- Branch: `security/require-batch-backed-inventory-inward-2026-12-11`
- Head: `ec9dcb1356ae1969f0397b42f0e1d0d8f4222c3c`
- Draft/open/unmerged.
- Requires inward movements to match an unposted batch for the same store, SKU and exact quantity.
- Preserves the three observed legitimate inward paths: supplier GRN (multiple lots), manual batch inward, and purchase-invoice GRN batch.
- Locks batch rows during validation and rejects already-linked or partially consumed batches to prevent replay.
- Preserves non-inward movement types and authenticated execute grant.
- Adds seven pgTAP source-contract/grant assertions.
- GitHub Actions run `48725928586` is currently in progress: application type-check and isolated Supabase startup are running; tests/build, clean migration replay and database regression suite have not completed yet.
- Vercel status checks are failing on the known build-rate limit; these are separate from GitHub CI and do not establish application test failure.

### SEC-INV-03 status
- Finding confirmed from live function definition and app call-site review.
- Remediation committed in PR #18; not yet CI-verified.
- No live database migration, merge, deployment or data change performed.
- Staging/UAT remains blocked because only `lokli-dev` is visible and no PR #15 branch deployment exists.


## Inventory verification continuation — 2026-12-11

### PR #18 final CI
- Run `48725928586` completed successfully on head `ec9dcb1356ae1969f0397b42f0e1d0d8f4222c3c`.
- Both jobs passed: TypeScript/app tests/build and isolated Supabase startup/full migration replay/database security regression tests.
- PR #18 remains draft/open/unmerged; no live migration applied.

### SEC-INV-04 — positive physical-count adjustment batch bypass
- Live RPC inspection showed `record_lokli_inventory_movement` accepted positive `adjustment` quantities without a batch.
- The actual retailer inventory UI sends positive and negative physical count adjustments directly to this generic RPC. Negative adjustments reduce stock and are handled by the batch-consumption trigger; positive adjustments added saleable stock with no batch record.
- This was a separate remaining route after the inward-only guard. No exploit or live write was attempted.
- PR #19: https://github.com/saurabhtripathi80-maker/lokli-commerce-mvp/pull/19
- Branch `security/batch-backed-positive-stock-adjustments-2026-12-11`; latest head `0aed8914e13b920cc27c5ec9a91d74abbc5851b1`; draft/open/unmerged.
- PR #19 extends the movement guard to positive adjustments, adds an atomic batch-backed adjustment RPC, and updates the inventory UI to capture batch/lot reference, audit reason, optional dates and optional cost. Negative adjustments retain their existing stock-reduction route.
- Adds pgTAP and UI regression tests. Static diff review completed; CI is **not verified** because GitHub Actions API currently returns zero workflow runs for the PR head. Vercel checks show the known build-rate-limit failure.
- PR #19 is targeted to integration branch to match CI's PR base-branch filter; still no workflow run observed.

### Supplier adjustment-note audit
- Supplier invoice adjustment-note tables have RLS enabled and authenticated SELECT-only grants; no authenticated direct INSERT/UPDATE/DELETE grants were found.
- Party-read policies use `private.is_lokli_org_member`, which requires active organization, active membership and owner/admin/manager role.
- The adjustment-note reserved-balance trigger locks the supplier invoice row and enforces aggregate issued/applied notes against unpaid balance. The SKU-aware v2 RPC also validates invoice-line ownership, SKU mapping, quantity reservation and GST calculations. No confirmed defect established in this slice; continue with supplier return/stock adjustment workflows.

### Current staging status unchanged
- No separate staging Supabase project or PR #15 branch deployment is evidenced. No staging E2E/UAT has run.
- Do not apply PR #18/#19 migrations to `lokli-dev` until migration-lineage reconciliation and owner approval are complete.


### PR #19 latest-head and CI recheck
- Latest head after follow-up documentation commit: `5ee174ee1c146b522f28861fbd6c85a686e5bd66`.
- Retargeted PR #19 to `integration/production-readiness-2026-12-10` (the base-branch pattern in `.github/workflows/ci.yml` includes integration branches) and pushed a follow-up commit to prompt PR synchronization.
- GitHub Actions API still reports zero workflow runs for the PR head and merge ref. PR #19 remains CI-unverified; do not merge until a fresh full CI run exists.
- Vercel status contexts remain failed on the previously observed build-rate limit. No deployment or paid upgrade attempted.


## Latest execution status refresh — 2026-12-11 12:06 IST

### PR #18 CI completion
- PR #18 head `ec9dcb1356ae1969f0397b42f0e1d0d8f4222c3c`.
- GitHub Actions run `48725928586` completed with overall success.
- App job: type-check, tests and production build all passed.
- Database job: isolated Supabase startup, full clean migration replay, and database security regression tests all passed.
- PR #18 remains draft/open/unmerged. No live migration applied.

### Supplier adjustment-note audit (read-only)
- Inspected live `create_lokli_supplier_adjustment_note_v2` and `respond_lokli_supplier_adjustment_note` SECURITY DEFINER implementations, their public SECURITY INVOKER wrappers, execute grants, and table constraints.
- Creation path locks the supplier invoice row, validates buyer/supplier organisation membership by note type, ties each adjustment line to the selected invoice and PO SKU, validates tax calculations, and reserves against prior issued/applied adjustment quantities.
- Response path locks the adjustment note and invoice, rechecks the responding counterparty role, revalidates remaining SKU quantity and unpaid invoice balance before applying; already-responded notes are rejected.
- Unique constraint exists on supplier organisation + note type + note number; note-item foreign keys bind invoice line and PO item.
- No confirmed exploitable defect established in this focused pass. This is not a complete supplier returns/credit-note workflow UAT; keep the audit open for attachment storage policy, invoice/PO consistency and end-to-end accounting reconciliation.

### Staging status remains unchanged
- One visible Supabase project (`lokli-dev`), no separate staging project.
- No PR #15 branch deployment found in either linked Vercel project.
- Staging E2E and UAT evidence remain 0.
- No settings, deployments, live DB writes or paid upgrades performed.


## SEC-PROC-04 — supplier adjustment-note attachment immutability — 2026-12-11

### Finding
- Read-only inspection of live `private.attach_lokli_supplier_adjustment_note_document(uuid,text)` confirmed that an authorised manager from either linked organisation can update `document_path` repeatedly, including after note status changes to `applied` or `rejected`.
- The RPC already locks the note row, validates active owner/admin/manager membership, binds the path to the invoice and one of its parties, and checks that the object exists in the private bucket.
- The UI uploads immediately after note creation and then calls the attachment RPC. No legitimate workflow observed requires replacing an attachment or changing it after response.
- Evidence could therefore be replaced after the financial decision, or replaced repeatedly while pending. No write or exploit was attempted.

### Remediation PR #20
- URL: https://github.com/saurabhtripathi80-maker/lokli-commerce-mvp/pull/20
- Branch: `security/lock-adjustment-note-attachments-2026-12-11`
- Head: `8b6d1c767455e310256f763b4b21371c81af55c8`
- Draft/open/unmerged.
- Preserves current live SECURITY DEFINER implementation and wrapper/grants.
- Adds status guard: only `issued` notes may receive a document.
- Adds first-attachment-only guard: existing document_path cannot be replaced.
- Adds five pgTAP source-contract and privilege assertions.
- GitHub Actions run not yet created/visible at roadmap update time; CI pending.
- No live migration or storage change performed.

### Current security/CI snapshot
- PR #12–#18: clean CI passed (PR #18 run `48725928586`).
- PR #20: draft remediation; CI not yet started/visible.
- All PRs remain unmerged; no live migrations applied.
- Staging remains unverified: only `lokli-dev` is visible, no PR #15 branch deployment exists, and no staging E2E/UAT evidence has been recorded.


### Follow-up scope expansion — positive physical-count adjustment
- Further retailer UI call-site tracing found a second route through the same generic inventory RPC: `movement_type='adjustment'` with positive quantity. The current UI explicitly allowed positive and negative physical-count corrections, and positive values increased saleable stock without a batch.
- PR #18 was expanded on head `c94b53add22b92d8a2e7f29feb7627738d795dc3`: database rejects positive generic adjustments; retailer UI now labels physical-count adjustment reduction-only and directs increases to batch inward; negative corrections remain supported.
- Regression suite expanded from seven to eight assertions.
- New-head GitHub Actions run `48730021907` is in progress; earlier PR #18 clean CI does not verify this new change.
- PR #20 run `48729897127`: app job passed; isolated migration replay passed; database security regression tests still running at this checkpoint.


### PR #20 CI completion
- GitHub Actions run `48729897127` completed successfully.
- App type-check/tests/build passed; isolated Supabase startup, full clean migration replay and database security regression tests passed.
- PR #20 remains draft/open/unmerged; no live migration applied.
- PR #18 expanded-head run `48730021907` is still in progress at this checkpoint (type-check and isolated Supabase startup underway).


## SEC-INV-04 — generic customer-return stock bypass — 2026-12-11

### Finding
- Read-only live RPC inspection confirmed `record_lokli_inventory_movement` accepted `movement_type='return'` with positive quantity and directly increased saleable on-hand stock.
- This path did not require a source sale/order, returned line-item linkage, returned quantity validation, condition inspection, quarantine, or batch/restock decision.
- Retailer UI inventory movement selector does not expose a customer-return option, but the authenticated RPC remains directly callable by authorised inventory roles. No exploit or write was attempted.
- POS payment refund RPC is separate: it records money refunds and updates payment status; it does not itself restore inventory. This separation should remain explicit.

### Remediation
- PR #18 expanded again, latest head `860ee6eec68f9e0e05f0cd2b590292148fb08c4a`.
- Generic `return` movement is rejected until a dedicated returns intake workflow exists.
- Existing generic inward requires an exact, unposted batch; positive physical-count adjustment is blocked; UI exposes reduction-only physical-count adjustments.
- Regression suite expanded to nine assertions.
- Latest CI run `48731963320` is in progress; latest-head verification pending.
- Previous expanded head `c94b53add22b92d8a2e7f29feb7627738d795dc3` passed complete CI run `48730021907` (app checks/build and isolated database migration replay/security tests).

### Product implication
- A future customer-return module must first link the original sale/order and item, validate the remaining returnable quantity, capture reason and condition, quarantine pending inspection, and only then allow an authorised restock into a traceable batch. Damaged/expired goods must not re-enter saleable stock.
- No live database changes; PR remains draft/open/unmerged.


### PR #18 latest-head CI completion
- Latest head `860ee6eec68f9e0e05f0cd2b590292148fb08c4a` completed GitHub Actions run `48731963320` successfully.
- App type-check/tests/build and isolated Supabase startup/full clean migration replay/database security regression tests all passed.
- PR #18 remains draft/open/unmerged. No live migration applied; staging and live migration parity remain unresolved.


## SEC-POS-02 — cash-register movement idempotency — 2026-12-11

### Finding
- Read-only inspection of live `record_lokli_cash_register_movement` found duplicate `(shift_id, request_id)` keys returned the existing row without checking direction, amount, reason, store or actor.
- The UI generated a new UUID on every submit attempt, so retrying after an uncertain network result could create a second paid-in/paid-out entry.
- The shift row is locked by the RPC before the duplicate lookup, so same-shift calls are serialized; the defect is payload mismatch acceptance and unstable client retry identity, not a demonstrated race.
- No cash movement was created or replay attempted.

### Remediation PR #21
- URL: https://github.com/saurabhtripathi80-maker/lokli-commerce-mvp/pull/21
- Branch: `security/cash-register-movement-idempotency-2026-12-11`
- Head: `ac587fe6385937e9fc9cbbe3e809256e7bc6c069`
- Validates original store, actor, direction, amount and normalized reason on duplicate request ID; mismatched key reuse rejected.
- UI retains request ID and immutable payload after an uncertain failure, locks fields and offers a retry until success.
- Six pgTAP source-contract and privilege assertions.
- GitHub Actions run `48732371601`: in progress; type-check passed, app tests running, isolated Supabase startup in progress.
- Vercel preview statuses fail due existing build-rate limit; no plan upgrade or settings change made.
- Draft/open/unmerged; no live migration, cash movement or deployment performed.

### Related accounting check
- Cash refunds are separately recorded in `pos_payment_refunds` and included by shift close reconciliation in `cash_refunds_paise`; refund function does not restock inventory. Cash refund and physical item return must remain distinct workflows.


## SEC-KHATA-01 — Khata idempotency actor and audit-note binding — 2026-12-11

### Finding
- Read-only inspection of live `record_lokli_khata_credit` and `record_lokli_khata_repayment`, plus their repository migration lineage, confirmed duplicate `(store_id, request_id)` retries validated the customer and financial fields but did not compare the original `created_by` actor or the normalized audit note.
- A different authorised member of the same store could replay another member's request ID and receive the existing transaction ID. A retry with a changed note could also be accepted as an identical retry.
- This is a confirmed idempotency/audit-integrity gap. No replay, ledger write or customer data mutation was attempted.

### Remediation PR #22
- URL: https://github.com/saurabhtripathi80-maker/lokli-commerce-mvp/pull/22
- Branch: `security/khata-idempotency-actor-note-2026-12-11`
- Head: `b2e25e5d6d51479d3a44856970b8cf2e32b1631c`
- Draft/open/unmerged.
- Khata credit and repayment retries now require the original actor and normalized note to match; mismatched reuse is rejected.
- Preserves India-local due-date validation, per-customer advisory lock, account row locking, credit-limit enforcement, FIFO repayment allocation, cash-register trigger behavior and authenticated-only RPC grants.
- Adds eight pgTAP source-contract/authorization/preservation assertions.
- GitHub Actions run was not yet visible at the first check. Vercel preview contexts fail on the known build-rate limit; no paid upgrade or settings change.
- No live migration, Khata entry, deployment or data mutation performed.

### POS / Khata audit findings retained
- POS sale RPC uses a store-scoped request ID, cashier identity and full sale payload fingerprint; stock is locked/validated before posting, and payment + inventory + Khata credit posting occur in one database transaction.
- Khata customer summary computes outstanding, due-today and overdue balances from all credit entries and repayment allocations.
- Khata transaction detail RPC currently returns only the latest 100 transactions without pagination. This is a usability/history-completeness limitation for long-lived accounts, not a balance-calculation defect. Add cursor pagination before high-volume production use.
- Cash payments, cash Khata repayments and cash refunds are guarded by an open cash-register shift; shift reconciliation includes cash sales, Khata cash repayments, cash refunds, paid-in and paid-out.
- Payment refunds remain separate from physical product returns; no inventory restock is implied by a money refund.

### Latest verification
- PR #21 run `48732371601` completed successfully: application type-check/tests/build and isolated Supabase startup, clean migration replay and database security regression tests all passed.
- PR #21 remains draft/open/unmerged. PR #22 remains draft/open/unmerged pending CI evidence.
- Staging/UAT remains unverified; no live database writes or deployments performed.


## Latest POS / Khata / cash controls — 2026-12-11

### PR #21 — cash movement request idempotency
- GitHub Actions run `48732371601` completed successfully.
- TypeScript, application tests/build, isolated Supabase startup, full clean migration replay and DB security regression tests passed.
- Draft/open/unmerged; no live migration or cash movement.

### PR #22 — Khata retry actor + note binding
- URL: https://github.com/saurabhtripathi80-maker/lokli-commerce-mvp/pull/22
- Head: `b2e25e5d6d51479d3a44856970b8cf2e32b1631c`; draft/open/unmerged.
- Live read-only audit found credit and repayment idempotency replay omitted original actor and audit-note comparison.
- Migration now binds retries to original `created_by` and normalized note; financial fields, store scope, India-local due date, credit limit, FIFO allocation and cash-shift guard retained.
- CI run `48733647178` completed successfully: app type-check/tests/build and isolated Supabase startup, full clean migration replay and DB security regression tests all passed.
- No live migration or Khata transaction performed.

### SEC-POS-03 — serialize cash entries with shift close
- Confirmed from live trigger and close-RPC definitions that the cash trigger used an unlocked open-shift existence check while close locks the shift row `FOR UPDATE`.
- An overlapping cash payment, cash Khata repayment or cash refund could pass the unlocked check while close holds the row lock and potentially commit after the close totals were calculated.
- PR #23: https://github.com/saurabhtripathi80-maker/lokli-commerce-mvp/pull/23
- Branch: `security/serialize-cash-entries-with-shift-close-2026-12-11`; draft/open/unmerged.
- Trigger now selects the open shift `FOR SHARE`, serializing cash inserts against close's `FOR UPDATE`; all three cash trigger tables, actor matching, helper privileges and reconciliation calculations are preserved.
- Adds seven pgTAP lock/trigger/grant/reconciliation assertions.
- GitHub Actions run `48733880429` is in progress: install/checkout and isolated Supabase setup underway; no job result yet.
- Vercel preview checks remain subject to the known build-rate limit. No paid upgrade, project setting change, deployment or live DB write.

### POS / Khata audit scope remaining
1. Verify PR #23 full CI and inspect test logs if any failure.
2. Review order-level COD collection/refund interactions with POS split invoices and partial payments.
3. Audit Khata write-off semantics and any direct table mutation paths; ensure no balance-changing operation bypasses the allocation ledger.
4. Review payment gateway capture/refund reconciliation and webhook duplicate/out-of-order events.
5. Add cursor pagination for Khata transaction history (current detail RPC is capped at 100 rows).
6. Continue supplier return/stock-return and accounting reconciliation audit.

No staging project, staging deployment, E2E run or UAT sign-off has been evidenced. PRs remain draft/open/unmerged; no live migrations or data changes were made.


## COD multi-invoice and cash-close follow-up — 2026-12-11

### PR #23 — cash entry / shift-close serialization
- URL: https://github.com/saurabhtripathi80-maker/lokli-commerce-mvp/pull/23
- Head: `9ab7615304c30d23cfbb624ec7659b3ee87128f1`; draft/open/unmerged.
- CI run `48733880429` completed successfully: application type-check/tests/build and isolated Supabase startup, full clean migration replay and DB security regression tests all passed.
- No live migration, cash transaction, deployment or UAT.

### SEC-POS-04 — final COD collection retry ordering
- Read-only inspection confirmed the final successful COD collection changes the order from `cod_due` to `paid`, while the collection RPC checked `cod_due` before looking up the idempotency request. A retry after a lost success response therefore failed instead of returning the existing payment.
- Duplicate replay also did not compare the original `received_by` cashier.
- PR #24: https://github.com/saurabhtripathi80-maker/lokli-commerce-mvp/pull/24
- Branch: `security/cod-final-payment-idempotent-replay-2026-12-11`; draft/open/unmerged.
- Reorders duplicate replay before the new-payment `cod_due` guard and binds the retry to the original cashier, order, amount, method, reference and fingerprint. New collections remain COD-only.
- Adds eight pgTAP source-contract and grant assertions.
- GitHub Actions run not yet visible at this checkpoint; Vercel contexts may still fail due the existing build-rate limit.
- No live order/payment/migration/deployment change.

### Multi-invoice COD accounting observation
- Live `create_lokli_order_pos_partial_sale` permits multiple POS sale/invoice rows for one COD order. The order-level COD collection RPC currently attaches each collected payment row to the earliest sale row while calculating paid balance across all invoices in the order.
- The paginated payment/refund ledger report labels each payment by the linked POS sale number. Therefore, for multi-invoice COD orders, an order-level collection can appear under the first invoice number even though the amount settles the order-level billed total.
- This is a report/reference-allocation ambiguity, not yet proven to alter aggregate order totals. Before changing schema, trace every payment/refund UI, invoice export and accounting consumer. Preferred durable design is an explicit order-level payment allocation/receipt reference rather than silently spreading or mislabelling one payment across tax invoices.
- Keep this as an open accounting reconciliation item; do not infer invoice-level settlement from the current payment-to-first-sale foreign key.

### Current CI / release state
- PR #21: green CI, draft/open/unmerged.
- PR #22: green CI, draft/open/unmerged.
- PR #23: green CI, draft/open/unmerged.
- PR #24: CI pending/not yet visible.
- All changes remain in separate task branches against the integration candidate. No PR merged, no live migration applied, no deployment made.
- Staging remains absent/unverified; no staging E2E or UAT evidence.


## Final COD refund and Khata capability follow-up — 2026-12-11

### SEC-POS-05 — online final-refund retry ordering
- Read-only inspection confirmed the online-order refund RPC checked that the order remained `paid` or `partially_refunded` before looking up the idempotency request. A successful final refund changes the order to `refunded`; retry after a lost response was therefore rejected before returning the existing refund.
- Duplicate replay also omitted original cashier comparison.
- PR #25: https://github.com/saurabhtripathi80-maker/lokli-commerce-mvp/pull/25
- Branch: `security/online-final-refund-idempotent-replay-2026-12-11`; draft/open/unmerged.
- Resolves exact replay before new-refund status guard and binds it to original cashier, payment ID and complete refund fingerprint. New online refunds still require paid/partially-refunded state.
- Preserves payment/sale/order locks, store refund permission, per-payment refundable amount, order-level refund aggregation, checkout group sync, cash-shift trigger and authenticated-only grant.
- Adds eight pgTAP assertions. CI run `48734440270` in progress at checkpoint.
- No live refund, migration, deployment or data mutation.

### PR #24 CI retry
- First attempt `48734210489`: application type-check/tests/build passed. Database job applied migrations through the new COD migration, then isolated Supabase startup failed because Docker could not bind Inbucket host port 54324 (address already in use); migration replay and pgTAP were skipped.
- Failed DB job was re-run; retry is queued/in progress. Treat PR #24 as **not yet CI-verified** until the rerun completes all DB tests.
- No source-code failure was reported in the first attempt; the failure was an isolated CI container port collision.

### Khata write-off / direct-write check
- Live Khata table grants show authenticated users have SELECT only; no direct authenticated INSERT/UPDATE/DELETE on `khata_transactions` or `khata_repayment_allocations`.
- No public/private Khata write-off RPC was found. The table constraint recognises `write_off`, but there is currently no exposed authorised workflow to record it.
- Treat write-off as **not implemented**, not as a working feature. A future write-off needs owner/manager authorization, reason/evidence, immutable transaction record, balance-safe allocation treatment and audit trail. Do not add direct table writes.

### Current task queue
1. Finish PR #24 database-job rerun and PR #25 full CI.
2. Audit payment gateway capture/webhook event ordering, refund provider reconciliation and COD multi-invoice payment reference/report semantics.
3. Review customer return intake and supplier return accounting as separate stock-vs-money workflows.
4. Add Khata transaction-history cursor pagination; summary balances already aggregate the full ledger.
5. Keep all PRs draft/open/unmerged pending dependency review, migration-lineage reconciliation, staging parity and UAT.


## Latest payment-gateway readiness audit — 2026-12-11

### PR #24 — final COD collection retry
- GitHub Actions run `48734210489` now fully green after retry.
- Both application type-check/tests/build and isolated Supabase startup, full migration replay and DB security regression tests passed.
- Draft/open/unmerged; no live payment/migration/deployment.

### PR #25 — final online refund retry
- GitHub Actions run `48734440270` fully green.
- Both application type-check/tests/build and isolated Supabase startup, full migration replay and DB security regression tests passed.
- Draft/open/unmerged; no live refund/migration/deployment.

### PR #26 — online payment gateway readiness audit
- URL: https://github.com/saurabhtripathi80-maker/lokli-commerce-mvp/pull/26
- Branch: `docs/payment-gateway-readiness-audit-2026-12-11`
- Head: `898c6c7043b12c5085a4234054b97177e1799b46`
- Draft/open; documentation only.
- Confirmed checkout is COD-only and webhook Edge Function verifies Razorpay/Cashfree signatures then stores events as `received`; no event processor, payment intent create/capture/reconciliation flow or payment-ledger posting was identified.
- Webhook duplicate event-ID branch does not compare payload digest; Cashfree signed timestamp freshness is not enforced; deployed Edge Function JWT setting remains unverified.
- Online intent/webhook inbox tables have server-only write access and customer-scoped intent read policy; no rows existed in inspected development DB at audit time.
- No gateway credentials read, no provider API calls, no webhook replay, no payment, no live DB mutation.
- Online payments must remain disabled until staging end-to-end provider verification, event state machine, amount/currency binding, order-ledger posting, refunds and operational recovery are complete.

### Updated payment work queue
1. Implement server-side intent creation/provider-order lifecycle and safe client confirmation only after staging setup and provider sandbox ownership approval.
2. Build webhook inbox processor with event-ID/payload collision detection, timestamp freshness policy, out-of-order state machine, intent/order/amount/currency binding, exactly-once order payment posting and safe retries.
3. Design explicit order-level payment receipt/allocation across multi-store child orders and multi-invoice POS invoices; do not silently assign an order-level payment to the first tax invoice.
4. Implement provider refund initiation and webhook reconciliation for partial/full refunds, separate from physical returns.
5. Add staging E2E suites, monitoring, reconciliation report and recovery runbook before any live gateway activation.

### Current CI status
- PR #21–#25: all clean isolated CI suites passed; each remains draft/open/unmerged.
- PR #26: documentation-only; no CI claim.
- No staging E2E or UAT evidence. No live migrations, payment transactions or deployments.


## SEC-POS-06 — order-level COD receipt / invoice allocation audit — 2026-12-11

- PR #27: https://github.com/saurabhtripathi80-maker/lokli-commerce-mvp/pull/27
- Branch: `audit/order-level-cod-receipt-allocation-2026-12-11`
- Head: `2cb38c2279d005b75a28dac69cbe9dcf5a1af516`
- Draft/open/unmerged; documentation-only.
- Read-only trace confirmed order-level COD collections are calculated across all invoices but inserted as `pos_payments` against the earliest invoice. POS receipt print, payment/refund registers and payment/refund CSV ledgers then display that invoice number. This is a confirmed reference/allocation ambiguity, not evidence of incorrect aggregate COD balance or double charging.
- Recommended design is an explicit order-level receipt plus a separate invoice-allocation ledger; no allocation policy or schema has been implemented.
- Multi-store checkout groups still collect at each store-order level; checkout-group status synchronization is not a single cross-store receipt.
- No live DB writes, payment/refund activity, migrations, deployment or paid changes.

### Updated immediate POS task sequence
1. Build a compatibility matrix of every payment/refund UI, receipt print, ledger export, report, cash-shift reconciliation and downstream accounting consumer.
2. Confirm with the product owner the invoice-allocation policy (oldest outstanding invoice first, proportional allocation, or explicitly unallocated order-level receipt). Do not silently allocate.
3. Design backward-compatible receipt/allocation tables and historical payment treatment; retain immutable tax invoices and avoid auto-reallocating legacy payments.
4. Implement only on a separate task branch with pgTAP tests, reconciliation queries and staged migration replay.
5. Keep existing COD path unchanged until staging parity and E2E reconciliation pass.

### Release gate refresh
- Staging E2E: not run / no evidence.
- UAT sign-off: none recorded.
- Production release: blocked by migration-lineage reconciliation, staging deployment/API verification, identity/deployment topology and end-to-end financial reconciliation.


## SEC-POS-07 — payment/refund consumer compatibility matrix — 2026-12-11

- PR #28: https://github.com/saurabhtripathi80-maker/lokli-commerce-mvp/pull/28
- Branch: `audit/payment-refund-consumer-matrix-2026-12-11`
- Head: `26c8f1bb5c17deeea73b6b72dbe3635130276fa7`
- Draft/open/unmerged; documentation only.
- Maps POS receipts, payment/refund UI, order invoice history, cash register/shift close, manager review, paginated reports, CSV exports, monthly packs and multi-store checkout.
- Confirmed UI omission: payments are filtered by payment date but linked sale metadata is fetched only for sales created in the selected period. A recent collection for an older invoice can be omitted from the collection register and order invoice history.
- Confirmed reporting semantics issue: `net_after_refunds` subtracts period refunds from period sales without matching refunds to the period's sales. This is not reliable invoice-cohort net sales; show gross sales and period refunds separately unless a clear restatement methodology is defined.
- Cash shift calculations count payment/refund rows, not invoice allocations; preserve that invariant.
- Multi-store checkout has a parent checkout group and separate store orders; payment status is aggregate, but no cross-store receipt/settlement exists.
- No application/schema changes, no transaction rows read or modified, no payments/refunds, no migrations/deployments.

### Next implementation lane
1. Fix the retailer collection register/history query so transaction-date filtering does not discard old invoice references; add regression tests for old invoice + current payment/refund.
2. Correct summary/monthly pack labels and definitions: separate gross sales and refunds issued during the period; don't call mixed-period subtraction net sales.
3. Design order-level receipt and explicit invoice allocation with refund linkage, while preserving cash-shift accounting and store-level checkout boundaries.
4. Run staging E2E and migration-parity checks before merge/release.


## SEC-POS-07 follow-on implementation — PR #29 — 2026-12-11

- URL: https://github.com/saurabhtripathi80-maker/lokli-commerce-mvp/pull/29
- Branch: `fix/payment-date-range-and-report-period-metrics-2026-12-11`
- Head: `9cf8235d4b6ecb10ff3b3a221274ad8cfdc2d008`
- Draft/open/unmerged; CI run `48748800478` started; verification pending.
- Retailer payment screen now fetches sale metadata for payment/refund rows by transaction references, independent of invoice creation date, in chunks of 500. Invoice history is seeded from both selected-period invoices and transaction-linked invoices.
- Report summary card now shows gross sales and refunds issued separately.
- Monthly pack history now shows gross sales and refunds separately and warns refunds may relate to older invoices. The stored legacy `net_after_refunds_paise` field is retained for backward compatibility and is no longer presented as net sales in these UI summaries.
- Adds source-contract regression tests for older invoice/newer payment visibility and period sales/refund labels.
- No database schema/migration or ledger mutation. No historical reallocation, live transaction changes, deployment or paid action.

### Verification required for PR #29
1. Type-check, tests and frontend build must pass.
2. Isolated Supabase startup, full migration replay and DB security tests must pass.
3. Review query performance and the existing per-source 1,000/2,000 row caps; consider cursor pagination/server RPC before pilot-scale volume.
4. Staging test older invoice + current-period payment/refund and cross-month refund reporting.


## Execution refresh — payment and returns work — 2026-12-11

### PR #29 — payment date joins and period refund labels
- Application type-check, automated tests and production build passed.
- Isolated Supabase startup, complete clean migration replay and database security regression tests passed (run `48748800478`).
- PR remains draft/open/unmerged. No live DB or ledger changes.
- Review note: the client query path still has existing per-source row caps (payments/sales/refunds). Validate realistic volume and implement cursor/server-side pagination before high-volume pilot; staging browser verification remains outstanding.
- Vercel preview contexts fail due to the existing build-rate limit; no upgrade or settings change was made.

### PR #30 — SEC-POS-08 order-level receipt/allocation design
- URL: https://github.com/saurabhtripathi80-maker/lokli-commerce-mvp/pull/30
- Branch: `design/order-level-payment-receipt-allocation-2026-12-11`
- Head: `2532b25c9a62205786f4c808e4691cd4fe3d78fe`
- Draft/open/unmerged; documentation-only.
- CI run `48752001315` passed application type-check/tests/build and isolated Supabase startup, complete migration replay and database security regression tests.
- Defines a proposed one-receipt-per-store-order model, invoice allocation ledger, refund allocation reversals, cash-shift invariants, legacy-data protection and 16 regression scenarios.
- FIFO collection allocation and LIFO refund reversal are proposals only; require accounting-owner approval before implementation.
- No schema/RPC/ledger/payment/refund/deployment changes.

### PR #31 — customer return/refund/restock workflow gap audit
- URL: https://github.com/saurabhtripathi80-maker/lokli-commerce-mvp/pull/31
- Branch: `audit/customer-return-and-restock-gap-2026-12-11`
- Head: `9f632482c8260b7c61f948722f617eb21d66b112`
- Draft/open/unmerged; documentation-only; CI status not yet verified.
- Read-only trace confirms accepted-order reservation and cancellation release paths, a separate financial refund ledger, and batch-backed inward controls. No complete customer physical-return workflow was identified in the inspected integration paths.
- Design covers customer request, retailer acceptance, physical intake, inspection, quarantine, return-origin batch restock, separate refund outcome, store isolation, idempotency and reconciliation tests.
- Manual batch inward must not be used as a substitute for a customer return. No stock, refund, schema, storage or deployment changes.

### Current release evidence
- Staging Supabase project/deployment: not established or verified.
- Staging E2E suites: 0 evidenced.
- UAT sign-offs: 0 recorded.
- Vercel preview: blocked by build-rate limit; no paid upgrade or settings change.
- Live migration/data changes, PR merges and production deployment: none performed.
- Production readiness remains blocked by DB-01 migration semantic reconciliation, staging parity, deployment/API topology, identity verification, full financial/inventory reconciliation and real-store UAT.

### Next task order
1. Complete PR #31 CI and inspect any failures.
2. Review PR #29 query caps and add pagination or server-side aggregation plan with evidence.
3. Continue supplier returns, supplier invoice/PO consistency and stock-ledger accounting reconciliation.
4. Design customer return workflow implementation only after owner approval of return window, category rules, inspection/disposition policy and refund rules.
5. Continue DB-01 trusted-source recovery and staging/deployment blockers; do not merge or apply live migrations without explicit approval.


### PR #31 CI result
- GitHub Actions run `48752455306` completed successfully: application type-check/tests/build, isolated Supabase startup, complete clean migration replay and database security regression tests passed.
- PR #31 remains draft/open/unmerged; no live return, stock, refund, schema or deployment changes.

### PR #32 — supplier return/stock-credit reconciliation audit
- URL: https://github.com/saurabhtripathi80-maker/lokli-commerce-mvp/pull/32
- Branch: `audit/supplier-return-stock-credit-reconciliation-2026-12-11`
- Head: `3a5ff3a2be12009ac1dabc23c47e451489009b24`
- Draft/open/unmerged; documentation-only; CI run `48752742736` queued at last check.
- Records current PO/dispatch/GRN, supplier invoice, adjustment-note, payment/reversal and statement-reconciliation controls.
- Identifies the missing physical supplier-return workflow in the inspected paths; separates batch-level physical return from supplier credit-note and payment settlement.
- No stock, supplier credit, invoice, payment, reversal, schema or deployment changes.


### PR #32 — supplier physical return/credit reconciliation audit
- CI run `48752742736` fully passed: application type-check/tests/build, isolated Supabase startup, complete clean migration replay and database security regression tests.
- PR remains draft/open/unmerged; documentation-only. No stock, supplier credit, invoice, payment, reversal, schema or deployment changes.

### PR #33 — supplier invoice/GRN matching and payment-reversal idempotency audit
- URL: https://github.com/saurabhtripathi80-maker/lokli-commerce-mvp/pull/33
- Branch: `audit/supplier-invoice-grn-and-reversal-reconciliation-2026-12-11`
- Head: `241d169fd8e33a54516536722e06c9e0dd08d9d1`
- Draft/open/unmerged; documentation-only; CI run `48753186425` in progress at last check.
- Finding SUP-INV-04: invoice review aggregates accepted GRN quantity by PO item across all dispatches, despite invoice line having exact `dispatch_item_id`; can allow one partial dispatch's receipt to satisfy another dispatch's invoice review.
- Finding SUP-PAY-03: supplier payment reversal idempotent replay checks payment ID but does not bind amount, actor, reason or reversal reference to the original request.
- Design-only recommendations and regression cases; no SQL/schema, invoice status, payment/reversal, supplier credit, staging or production changes.

### Procurement audit next steps
1. Verify PR #33 CI and inspect the test/build result.
2. Prepare isolated fixes for exact dispatch-item GRN matching and supplier reversal payload binding, with pgTAP coverage. Keep PRs draft/open; no live migrations.
3. Run a focused review of invoice intake and GRN conversion tax rounding, free-quantity valuation and duplicate invoice identity; distinguish accounting policy questions from code defects.
4. Do not reclassify historical invoice statuses or payment reversals automatically; require dry-run reconciliation and owner/accounting approval.


### PR #33 CI result
- CI run `48753186425` completed successfully: application type-check/tests/build, isolated Supabase startup, full clean migration replay and database security regression tests passed.
- PR remains draft/open/unmerged; audit documentation only.

### PR #34 — exact supplier invoice-to-GRN dispatch-item matching
- URL: https://github.com/saurabhtripathi80-maker/lokli-commerce-mvp/pull/34
- Branch: `fix/supplier-invoice-grn-dispatch-item-matching-2026-12-11`
- Head: `4694247a832d78d2d46277b046b898d61980f464`
- Draft/open/unmerged; CI run `48753467226` queued at last check.
- Replaces PO-wide GRN accepted quantity aggregation with exact `dispatch_item_id` matching and scopes receipt rows to the invoice's dispatch.
- Adds database source-contract assertions for the join, dispatch filter and grouping.
- No historical invoice status rewrite, stock/payment mutation, live migration or deployment.


### PR #34 CI result
- CI run `48753467226` fully passed: type-check, automated tests, production build, isolated Supabase startup, complete empty-database migration replay and database security regression tests.
- PR remains draft/open/unmerged. This is clean-replay evidence only; no staging or live migration has been run.

### PR #35 — supplier payment reversal payload-bound idempotency
- URL: https://github.com/saurabhtripathi80-maker/lokli-commerce-mvp/pull/35
- Branch: `fix/supplier-reversal-idempotency-payload-binding-2026-12-11`
- Head: `921b1caf2314c820eb5376901872c9bad4eff33d`
- Draft/open/unmerged; CI run `48753739080` queued at last check.
- Exact retry now requires matching payment, invoice, amount, normalized reason, reference and actor; changed payload with reused key is rejected.
- Existing owner/admin permission, ledger reconciliation and unreversed payment cap retained.
- Additive function replacement and database assertions only; no existing payment/reversal rows changed and no live migration/deployment.


### PR #35 CI result
- Initial run `48753739080` failed six source assertions because the test's whitespace-normalization regex was incorrectly escaped; application type-check/tests/build and clean migration replay passed.
- Corrected test normalization to PostgreSQL POSIX whitespace class `[[:space:]]+`.
- Rerun `48754092958` fully passed: application type-check/tests/build, isolated Supabase startup, complete empty-database migration replay and database security regression tests.
- PR remains draft/open/unmerged.

### PR #36 — purchase invoice GST component reconciliation
- URL: https://github.com/saurabhtripathi80-maker/lokli-commerce-mvp/pull/36
- Branch: `fix/purchase-invoice-gst-split-validation-2026-12-11`
- Head: `2be46fdd4d12c69826193991780e2d302bd8e208`
- Draft/open/unmerged; CI run `48754370373` queued at last check.
- Approval and GRN conversion now require CGST + SGST + IGST to reconcile with GST calculated from the line rate (within ₹0.01); the previous all-zero component bypass is removed.
- OCR review UI now flags missing GST split on taxable lines.
- Adds four pgTAP assertions. No historical invoice, GRN, batch, stock or tax rows changed; no live migration/deployment.

### Invoice intake review notes
- Browser-side OCR is Tesseract.js (English + Hindi) and is explicitly a suggestion; retailer manually matches SKU, quantity, rate, GST and batch before approval.
- Intake duplicate index scopes by store + supplier GSTIN + normalized invoice number and excludes rejected intakes. The exact whitespace normalization expression needs a focused PostgreSQL behavior test before relying on it as a duplicate-proof control.
- Free quantity is received into inventory (`quantity + free_quantity`) while taxable value is calculated from billed quantity only. This is a reasonable invoice arithmetic model, but inventory valuation treatment of free units is not yet evidenced by the inspected paths; do not assume cost-of-goods valuation is correct until the downstream batch/valuation consumers are traced.
- GST component split was previously optional in both UI and SQL even where calculated GST was positive; PR #36 addresses this.


### PR #36 CI result — purchase invoice GST breakup
- CI run `48754370373` fully passed: application type-check/tests/build, isolated Supabase startup, complete clean migration replay and database security regression tests.
- PR remains draft/open/unmerged. No invoice, GRN, batch, stock or tax rows were changed; no live migration/deployment.

### PR #37 — purchase invoice duplicate identity normalization
- URL: https://github.com/saurabhtripathi80-maker/lokli-commerce-mvp/pull/37
- Branch: `fix/purchase-invoice-duplicate-normalization-2026-12-11`
- Head: `2d1fcd73675a154c7c0361421f687397eccd5870`
- Draft/open/unmerged; CI run `48754809531` in progress at last check.
- Audit found the original unique index expression in PR #? migration `20261207002500` contains a double-escaped whitespace regex (`\\\\s` at SQL source), so it does not reliably normalize spaces/tabs in invoice numbers. The PO-dispatch duplicate check uses a different single-backslash expression.
- PR #37 rebuilds the unique index with POSIX `[[:space:]]+`, uses normalized GSTIN or supplier-name fallback, retains rejected-intake exclusion, and preflights existing active duplicates so migration fails safely for manual review instead of merging/deleting records.
- Adds four pgTAP assertions. No intake/GRN/stock data changed; no live migration/deployment.

### Purchase invoice valuation check
- Traced `20261208154000_fifo_batch_cost_and_profitability_report.sql`: the batch-cost trigger derives purchase-invoice unit cost as `taxable_amount_paise / (quantity + free_quantity)`, rounded to paise, using the linked GRN invoice line. Thus free goods are included in received stock and their cost is spread across all units; no defect identified in this path.
- The same migration snapshots PO unit price for PO-backed GRN batches and records FIFO batch consumption cost. This is source-level evidence only; actual retailer accounting policy and sample-invoice valuation still require UAT/accounting sign-off.


### PR #37 — purchase invoice duplicate identity normalization
- URL: https://github.com/saurabhtripathi80-maker/lokli-commerce-mvp/pull/37
- CI run `48754809531` fully passed: TypeScript/type-check, application tests, production build, isolated Supabase startup, full clean migration replay and database security regression tests.
- Draft/open/unmerged. No live migration or data changes.

### PR #38 — inventory batch costing and profitability coverage audit
- URL: https://github.com/saurabhtripathi80-maker/lokli-commerce-mvp/pull/38
- Branch: `audit/inventory-batch-costing-coverage-2026-12-11`
- Head: `668b38c5b0fba616e46dcefb61c7a1775c4892b5`
- Draft/open/unmerged; documentation-only.
- Confirmed invoice GRN batch cost spreads taxable line amount across paid + free quantity. FIFO sale/fulfilment consumption snapshots batch unit cost; unknown-cost batches remain NULL.
- Identified unresolved landed-cost policy (freight/other charges/discount allocation), PO-backed cost variance/free quantity evidence, NULL-cost report coverage and no retailer-facing profitability report consumer evidenced in inspected migration.
- No code/schema/data/stock/financial/deployment changes. Accounting-owner decision required before cost-basis implementation.


### PR #38 audit correction — profitability report backend/UI trace
- Follow-up repository-wide trace found the backend RPCs `get_lokli_store_profitability_report` in migrations `20261208154100` and `20261208155300`, plus a UI panel in `SupabaseRetailerReports.tsx`.
- Confirmed UI defect: the component declared profitability state and rendered the panel but never called the RPC or set the state. PR #38 audit document and description were corrected; PR #39 implements the missing load.
- No data/schema/financial/stock changes.

### PR #39 — retailer FIFO profitability report loading
- URL: https://github.com/saurabhtripathi80-maker/lokli-commerce-mvp/pull/39
- Branch: `fix/retailer-profitability-report-loading-2026-12-11`
- Head: `cc257658c6d6a5f910aceeb5303537bf8bc3f0a1`
- Draft/open/unmerged; CI run `48755491179` queued at last check.
- Retailer report summary now requests the existing profitability RPC with the selected store and date range, surfaces errors, and populates the panel state. Source-contract tests added.
- No schema, ledger, stock, financial transaction, live data, deployment or paid-service changes.


### Profitability refund caveat — follow-up finding
- The FIFO profitability RPC does not join/subtract `pos_payment_refunds`; completed POS sale lines remain included after financial refunds. It also does not model physical return/restock or COGS reversal.
- PR #39 now labels the metric as a pre-refund FIFO estimate and directs retailers to the refund ledger. A future net-margin metric requires a linked physical return/refund allocation policy; payment refund alone must not imply stock returned.
- PR #38 audit records this limitation. No ledger/stock changes.

### PR #39 latest revision
- Latest head: `2515bb2ad866611dd9643e6eff3d6019741f7dae` (adds explicit refund exclusion caveat and regression assertion).
- CI run `48755491179` was running at last check; earlier run was superseded by the latest commit.


### PR #39 — retailer FIFO profitability report loading
- Latest head `2515bb2ad866611dd9643e6eff3d6019741f7dae`; CI run `48755660132` fully passed: application type-check/tests/build and isolated Supabase startup, complete migration replay and DB security tests.
- Draft/open/unmerged. Loads the existing store/date-scoped profitability RPC and discloses that payment refunds are not netted.

### PR #40 — refund register and physical returns audit
- URL: https://github.com/saurabhtripathi80-maker/lokli-commerce-mvp/pull/40
- Branch: `audit/refund-register-and-physical-returns-2026-12-11`
- Head: `b210ba4355349f5502cfd38f30786f166491d9a1`
- Draft/open/unmerged; documentation-only. CI run `48756173618` in progress at last check.
- Confirms refund ledger is financial-only; no customer physical-return/inspection/restock/FIFO reversal workflow was found. Financial refund does not initiate transfer and does not restore stock.
- Refund UI's 200-row history can understate previously refunded amounts for older partial refunds; database RPC remains authoritative and blocks excess refund. Records required policy decisions and safe return workflow.

### PR #41 — complete refund totals for listed payments
- URL: https://github.com/saurabhtripathi80-maker/lokli-commerce-mvp/pull/41
- Branch: `fix/refund-register-complete-payment-totals-2026-12-11`
- Head: `7027937cede6a9b09a20a771e353394f4d9044ee`
- Draft/open/unmerged; CI run `48756303983` queued at last check.
- Refund register keeps recent 200 rows for display, but separately fetches every refund row for the latest 200 listed payments in deterministic 1,000-row pages and computes full-history balances, scoped to the store. Latest 200 refund display is labelled. Payment selector remains latest 200 only.
- No schema, ledger, payment, stock, live DB, deployment or paid-service changes.


### Latest CI verification — refund and returns work
- PR #40 CI run `48756173618` fully passed: application type-check/tests/build and isolated Supabase startup, full migration replay and database security regression tests.
- PR #41 CI run `48756303983` fully passed: application type-check/tests/build and isolated Supabase startup, full migration replay and database security regression tests.
- PR #41 fixes refund-register balances for the latest 200 listed payments by paging through the complete refund history for those payments. Recent refund display remains latest 200 and is labelled. Payment selector remains latest 200.
- Neither PR is merged; no live financial, inventory or database changes.

### COST-06 — accepted supplier invoice price variance is not reflected in PO batch cost
- Added to PR #38 audit document in commit `4e55aa711104f08424a31868c1a385069fe15773`.
- PO-backed GRN batches snapshot PO item unit price. Supplier tax-invoice lines separately store actual invoiced unit rate and flag a price/taxable-value difference from PO. The inspected supplier-invoice review and payment paths do not revalue linked inventory batches from accepted invoice line prices.
- Consequence: FIFO consumption/profitability may use PO estimate after invoice accepted with variance. This is a cost-valuation accuracy gap, not evidence of wrong stock quantity or supplier payable.
- Recommendation: auditable variance adjustment linked invoice line → dispatch item → GRN item → batch, with remaining vs already-consumed quantities treated separately. Do not overwrite historical cost/COGS without approved accounting policy.
- COST-07 adds need for DB integration fixtures proving direct POS and online fulfilment movement costs reconcile once per sale/SKU.
- PR #38 follow-up CI run `48756805928` queued at last check; earlier source-audit CI run `48755681847` passed for the prior head.


### CI verification refresh — 2026-12-11 15:17 IST
- PR #38 inventory batch costing/profitability audit latest head `4e55aa711104f08424a31868c1a385069fe15773`: CI run `48756805928` completed successfully. Type-check, application tests, production build, isolated Supabase startup, complete clean migration replay and database security regression tests all passed. PR remains documentation-only, draft/open/unmerged.
- Master roadmap branch commit `cc85c3601d2e17fd30d507d5689240cd2027528c`: CI run `48756866734` completed successfully.
- COST-07 remains unverified at database integration level: no evidenced fixture yet proves direct POS and online-order fulfilment movement aggregation exactly once across split/partial movements and known/unknown-cost batches. No production-accounting claim is permitted from source trace or clean-replay CI alone.
- No PR merged, live migration/data/ledger/stock changed, deployment executed or paid service enabled.


### COST-08 follow-up — partial COD invoice profitability attribution
- Read-only inspection of live development function definitions found that `private.create_lokli_order_pos_partial_sale` creates each partial-bill fulfilment movement with `reference_type='store_order'` and `reference_id=store_order.id`; the sale number appears only in the movement note.
- The current profitability RPC joins each POS sale to fulfilment movements by the shared source store-order ID + SKU. Multiple partial POS sales for the same order can therefore each aggregate the same movement set. This is a confirmed source-level attribution defect; no transaction rows were queried and no live misstatement is claimed.
- A second issue: summary caps costed quantity with `least(sold_quantity,known_quantity)` but includes the full known cost whenever known quantity is at least sold quantity. Excess movement quantity can therefore still inflate COGS.
- PR #38 audit document updated at head `37d40053e1fd73b055e96c1609c6f712563a6564`; PR description updated. COST-08 remediation and regression matrix recorded. This latest documentation commit has no associated CI run yet; prior head CI run `48756805928` passed, but does not validate the new audit text or any code fix.
- Required implementation: bind new partial-bill movements to exact POS sale; validate legacy sale-number note mapping; expose over-consumption as reconciliation exception; exclude inconsistent lines from gross-profit calculations; add DB fixtures for direct POS, single and multiple partial invoices, split FIFO batches, known/unknown cost and over-consumption.
- No live POS/order/inventory/payment/refund rows read or changed; no migration, deployment, merge or paid service action.


### COST-08 remediation implementation — PR #42
- Open draft PR: https://github.com/saurabhtripathi80-maker/lokli-commerce-mvp/pull/42; branch `fix/partial-invoice-fifo-attribution-2026-12-11`; head `2c5aeef7c01f979624dc9248728c9fcba5692b88`.
- New migration binds new partial-COD fulfilment movements to exact POS sale IDs, attributes legacy partial movements by exact sale-number note, and avoids reusing generic order-level movements when multiple completed invoices exist.
- Profitability report now flags over-consumed sale/SKU groups and excludes them from trusted cost coverage and gross profit rather than counting excess COGS.
- Added pgTAP source-contract checks and a two-partial-invoice fixture. GitHub Actions CI is not yet evidenced; Vercel deployment status is rate-limit failure and does not verify SQL.
- No live migration, historical data rewrite, stock/financial transaction, deployment or paid action.


#### PR #42 verification update
- Latest head `6dd3e6fd33082f9044c941acc2918f7d261d3d90`; added two regression assertions for excluding over-consumed COGS and reporting excess quantity.
- Read-only preflight confirmed the migration's expected source fragments match the current dev function definitions at the intended locations. No live writes performed.
- GitHub Actions run not yet evidenced; Vercel checks are rate-limited and do not verify the database migration.


### COST-08 CI debugging update — 11 Dec 2026
- PR #42 first CI run `48759090618` failed in the Supabase migration job while starting/replaying the new migration; application type-check/tests/build passed. The first SQL parser error was in the dynamically constructed summary replacement fragment.
- A follow-up commit `291eef8fc5e2538856e2dd8cd688985bfc760401` changed summary-fragment construction, but CI run `48759877531` still failed at the result-payload fragment; application checks passed. This is a migration-authoring issue, not a proven runtime/data issue.
- Corrected result-payload fragment construction to explicit `chr(39)` concatenation in latest PR #42 head `468f4ea196c8bc1f9a27ef77747bb3426a332d04`. No CI run is yet visible for this latest head. Do not mark COST-08 complete until clean Supabase start, full migration replay and database security tests pass.
- Read-only constraint check confirms inventory_movements.reference_type accepts arbitrary values up to 40 characters (no enum/check restriction blocking `pos_sale`); no rows were queried or changed.
- Overall release gate remains blocked: no verified staging environment, no staging E2E or UAT sign-off, DB-01 live migration semantic reconciliation incomplete, Vercel preview rate-limited, and all remediation PRs remain unmerged.


### COST-08 latest migration correction — 11 Dec 2026
- PR #42 head now `f1314168cae51da3be7650c4ab5fb053498dad3b`.
- CI run `48760191298` failed in the migration job due to a mismatched dollar-quote delimiter in the cost projection fragment. Type-check, application tests and build passed.
- Corrected the delimiter and aligned the summary-fragment whitespace to the live function definition. Read-only preflight now reports exactly one match for the summary aggregation fragment and finds the result-payload fragment. No live function or data was changed.
- New CI run `48760501363` is pending for the latest head. Keep COST-08 unverified until the full migration replay and database security tests pass.

### COST-08 verification closure — 11 Dec 2026
- PR #42 latest verified head `b4ea5a04260ca19f1f4bff91a562634e3daad6a7`.
- CI run `48763839334` completed successfully: application type-check/tests/build, isolated Supabase startup, full migration replay from an empty database, and database security regression tests all passed.
- The preceding run `48763433441` exposed two failed pgTAP assertions (POS-sale movement predicate and over-consumption source-expression assertion). Both were corrected; the fresh run passed both jobs.
- COST-08 is verified against the repository's clean-database CI suite. PR #42 remains draft/open/unmerged. This is not live DB or staging verification; no migration or data change was applied to the connected development project.

### COST-06 lineage/design follow-up — 11 Dec 2026
- PR #38 audit updated at head `25f50cdcca9510f60cb998b00fb4484ad858201c` with read-only catalog/function evidence and a safe purchase-price-variance design contract.
- Confirmed source chain: supplier invoice line → exact dispatch item → one or more receipt rows across GRNs → PO-backed inventory batch. Receipt-item uniqueness is per GRN + dispatch item, so one dispatch item can map to multiple receipt rows/batches; adjustment must allocate only to eligible accepted/received quantities.
- Confirmed invoice-line source values include invoiced quantity, actual unit rate and taxable amount; invoice acceptance does not currently revalue the PO-price batch snapshot.
- Design separates consumed quantity (append-only COGS variance) from remaining quantity (auditable future batch-cost adjustment), preserves historical FIFO consumption snapshots, and leaves ambiguous/unaccepted variance unresolved.
- Free-unit treatment, credit-note reversals, landed charges/discounts/tax basis and consumed-vs-remaining accounting require accounting-owner approval. No schema/RPC/code change or financial data mutation was made.
- PR #38 remains draft/open/unmerged. CI for its latest documentation-only commit has not yet been confirmed.

### Refund / physical-return follow-up — 11 Dec 2026
- PR #38 COST-06 costing audit CI run `48764626223` is fully green: type-check/tests/build, isolated Supabase startup, complete migration replay and DB security tests.
- PR #40 audit updated at head `aa813c65cc51159d27d2a7af370fb30695f60322`. Read-only development catalog confirms `pos_payment_refunds` is the only public return/refund/restock-named table and `record_lokli_pos_payment_refund(...)` the only matching public/private function. No dedicated physical return intake/inspection/restock workflow was found in the inspected source/catalog scope.
- PR #41 separately addresses the truncated refund calculation by paging all refund rows for the latest 200 original payments in 1,000-row pages, store-scoped; the displayed refund history remains latest 200 and payment selector remains latest 200 payments.
- Physical return and financial refund must remain separate workflows. Refund does not restore stock; physical intake does not issue payment. Restock only after inspection/manager disposition; quarantine/damage/rejection must not increase sellable stock.
- PR #40 remains audit/design only. Return eligibility, categories, proof, inspection/disposition, partial refund/credit, valuation and credit-note policy require owner approval before implementation. No schema/UI/RPC/stock/refund/live-data/deployment changes.
- Latest PR #40 documentation commit CI has not yet appeared; do not mark it green until run is confirmed.

### DB-01 source-recovery attempt — 11 Dec 2026
- Re-opened the candidate map and extracted the exact 39 live-only migration names/versions and 38 repository-only candidates; the four ambiguous groups remain explicitly separated.
- Searched GitHub commit-message history for six representative live-only migration identifiers spanning catalogue foundation, FIFO batch consumption, customer offers, supplier relationships, monthly-report RPCs and organization/store membership foundation. No matching commits were returned.
- Searched pull-request titles/descriptions for the same functional areas. No original SQL patch source was recovered; PR #38 is an inventory-cost audit, not the missing original migration source.
- This is a bounded negative search, not proof that original SQL never existed. It leaves DB-01 blocked. Do not infer SQL from migration names or recreate missing migrations from current schema.
- Next safe source targets: GitHub deleted-file/path history and commit trees, deployment build artifacts or trusted local backups supplied by the owner. Any recovered SQL must be tied to an exact source commit/artifact and hash before semantic comparison.
- No live DB writes, migration-history edits, schema changes, staging creation, migration replay against live, or production changes.

### PR #40 verification update
- PR #40 follow-up commit `aa813c65cc51159d27d2a7af370fb30695f60322` completed CI run `48765222471` successfully: type-check, app tests, build, isolated Supabase startup, full clean migration replay and database security tests.
- A subsequent documentation-only CI evidence note was committed as `16da55499552d18ac50cd60ee35eb20f9c1dc53c`; its own run must be checked before claiming the latest head is green.


### Identity/backend ownership audit — 11 Dec 2026
- Added draft PR #43: https://github.com/saurabhtripathi80-maker/lokli-commerce-mvp/pull/43
- Source trace of the integration candidate confirms the browser Supabase Auth context and the Express/tRPC identity context are separate. `server/_core/context.ts` authenticates requests through the legacy Manus SDK and exposes a Drizzle `User`; it does not validate the browser Supabase access token.
- `protectedProcedure` and `adminProcedure` authorize from the legacy user/role model. AdminHub consumes tRPC; legacy retailer routers resolve tenant scope through Drizzle `platformProfiles`, `companies` and `stores`. Newer customer/retailer surfaces use Supabase Auth and Postgres organization/store memberships.
- This is a confirmed source-level split, not proof of an observed account compromise or deployed-system behaviour. Membership propagation, suspension/revocation parity and route-wide tenant isolation remain unverified.
- PR #43 adds documentation only. No auth configuration, code, credentials, user records, database objects, deployment settings or production systems were changed.
- Required next decision: approve one authoritative identity/authorization model, then inventory every legacy protected route and test Supabase-only, legacy-only, linked, suspended, revoked, expired-token, cross-store and admin cases in staging. Do not retire legacy auth or create an unreviewed token bridge before route parity and rollback are proven.
- PR #43 CI run `48766201587` was in progress at the time of roadmap update; verify the final result before calling the PR CI-verified.


### AUTH-01 route inventory follow-up — 11 Dec 2026
- PR #43 original audit commit `9e017c40b66e20c7b33bfa7e8ed0e5a8705c579f` completed CI run `48766201587` successfully: TypeScript, application tests, production build, isolated Supabase startup, full empty-database migration replay and database security regression tests.
- Added `docs/architecture/LEGACY_TRPC_ROUTE_IDENTITY_INVENTORY_2026-12-11.md` in PR #43 follow-up commit `46955f6f862ac725a9d973b1ed7da9bb580f8ccf`.
- Inventory covers root/auth/system, 20 retailer procedures and platform admin/customer/loyalty/notification/export routes. It records middleware gate, legacy identity source and the scope/helper checks visible at source level.
- Specific review flags: `retailer.myRole` accepts/defaults `organizationId=1`; `configurePartnerRule`, `customerLoyalty` and `redeemLoyalty` use generic protected middleware and need helper-level ownership tests; platform admin procedures depend on legacy `User.role`.
- These are review targets, not confirmed exploitable vulnerabilities. The route inventory commit has no associated CI run visible yet; do not extend the earlier green CI claim to this follow-up commit.
- Next: trace each route's called DB helper/RPC and underlying table policies; test cross-store, customer-vs-retailer, staff and revoked membership scenarios. Identity target-state approval is still required before implementation.
- No application code, SQL, credentials, user records, live DB, deployment settings or paid services changed.


### AUTH-03 helper/data-scope audit follow-up — 11 Dec 2026
- Added `docs/audits/AUTH03_LEGACY_HELPER_AND_REFUND_INVENTORY_AUDIT_2026-12-11.md` to PR #43, commit `7335ebcad1b207bb303abf92b08993581a75234a`.
- Confirmed legacy POS refund route derives store scope from authenticated legacy user and checks transaction→session→store ownership before calling refund helper.
- Confirmed helper `refundRetailerPosSale` increments POS line refunded quantity, directly increments `retailerInventoryBalances.availableQuantity`, inserts a financial refund and updates order/payment status in one DB transaction. It does not create a batch, physical-return intake, inspection/disposition or batch-origin ledger movement. This appears to bypass newer batch-backed stock-inward provenance and can mark returned stock sellable without inspection. High inventory-integrity control gap; source-level finding only, no live transaction tested.
- Also identified one-row membership ambiguity in `requireRetailerScope` and `requireCustomerRecord` due to `.limit(1)` without explicit store selection; policy must decide multi-store identity semantics.
- Loyalty admin summary selects first active program by issuer type without issuer ID, risking wrong/misleading summary where multiple active issuers exist.
- Positive controls: POS transaction is checked against derived store; PO helper scopes by retailer company; customer loyalty routes resolve customer record from authenticated legacy user; partner rule checks customer belongs to retailer store.
- No application code, SQL, schema, inventory, financial data, user records, credentials, deployment settings or live DB changed. Documentation only.
- Next: design a unified refund-versus-physical-return contract and safe migration plan; test multi-store identity assumptions and exact issuer selection. Do not patch legacy stock increments until the return accounting/inspection workflow is approved and regression fixtures are in place.


### Returns/refunds/inventory contract design — 11 Dec 2026
- Created draft PR #44: https://github.com/saurabhtripathi80-maker/lokli-commerce-mvp/pull/44
- Commit `0fc3bb637833d4eab8bac639d39502d8549a939e`, branch `design/returns-refunds-inventory-contract-2026-12-11`.
- Added `docs/architecture/RETURNS_REFUNDS_INVENTORY_CONTRACT_DESIGN_2026-12-11.md`: separates return request, physical receipt/inspection/disposition and financial resolution; defines per-line state machines, return-origin batch provenance, quarantine, refund idempotency, FIFO/COGS policy decisions, roles, reconciliation invariants, 17 regression scenarios and safe cutover sequence.
- PR #44 is design-only, draft/open/unmerged. No CI run was visible immediately after creation.
- Implementation is explicitly blocked on approved return eligibility, COD/split-tender refund policy, inspection permissions, tax/discount/khata treatment, FIFO cost valuation and write-off policy. Do not remove legacy refund stock increment before replacement workflow, parity tests and controlled cutover.
- No application code, SQL/schema, inventory, financial records, live database, deployment settings or paid service changed.
- Next: complete AUTH-03 trace of remaining helpers (especially loyalty issuer selection and multi-store membership semantics), then establish DB-01 source recovery evidence. Keep staging and policy approval as release gates.


### AUTH-03 schema uniqueness and loyalty issuer follow-up — 11 Dec 2026
- PR #43 audit addendum commit: `8fe836b48570f7e1a11cf9bd1741d908830e7761`.
- Corrected earlier membership ambiguity assessment: Drizzle schema declares `platformProfiles.userId` unique and `retailCustomers.customerUserId` unique. In the inspected legacy model, `.limit(1)` does not select among multiple memberships if deployed constraints match. Actual limitation: one profile has one company/store; multi-store retailer/customer identity needs a separate membership relationship model and explicit store selection. Not a confirmed exploit.
- Confirmed DATA-03-F: `platform.loyaltySummary` infers issuer type from beneficiary type but omits issuer ID; it selects first active program by type. Program creation/award logic is scoped by issuer type + issuer ID, so multiple programs per type are supported. Admin summary can show zero or unrelated points/history. Requires exact issuer ID and beneficiary relationship validation.
- DATA-03-G: redemption catalogue is global by schema (no issuer fields); may be intentional platform-wide catalogue. Product decision required before treating as a defect.
- AUTH-03-A remains the strongest blocker: legacy POS refund helper directly increments sellable inventory without batch-backed physical return/inspection provenance.
- No code, schema, data, live DB or deployment changes.


### CI verification update — 11 Dec 2026
- PR #44 returns/refunds/inventory design commit `0fc3bb637833d4eab8bac639d39502d8549a939e`: CI run `48767619421` completed successfully. This is documentation-only CI and does not validate runtime behavior or staging.
- PR #43 AUTH-03 audit addendum commit `8fe836b48570f7e1a11cf9bd1741d908830e7761`: CI run `48768050751` was still in progress at last check. Do not claim it passed until completed.


### DB-01 historical source recovery pass — 11 Dec 2026
- Migration lineage evidence map updated in commit `8b4a926dce11214be2f7391cd53bedbd862853c2`.
- Targeted commit-history searches for six representative live-only migration identifiers returned no matching commit records. This is bounded search evidence, not proof the sources never existed.
- Three historical deletion diffs preserve full SQL bodies for repository-side migration candidates: `20261207001800_retailer_inventory_batches_and_grn_expiry_tracking.sql`, `20261207001900_inventory_batch_fifo_and_expiry_guards.sql`, and `20261207002000_manual_inventory_inward_batch_tracking.sql`. Their commits indicate source was moved to a feature branch, but the surviving branch ref has not yet been established. These are not substitutes for the 39 live-only SQL sources.
- Live-only original SQL recovered in this pass: **0/39**. No migrations were synthesized or replayed.
- PR #43 AUTH-03 addendum CI: run `48768050751` completed successfully.
- DB-01 remains a hard release blocker. Next action: identify the exact feature branch/PR ancestry for moved migration sources, then continue source recovery from trusted Git objects and deployment artifacts.


### DB-01 branch-trace follow-up — 11 Dec 2026
- Located surviving source branch: `feature/supplier-procurement-regression-tests`.
- Verified exact Git blob equality for the three historical inventory migration candidates against their deletion commits:
  - `20261207001800_retailer_inventory_batches_and_grn_expiry_tracking.sql`: `24396203d119a630124dab9cf48ee7dfe0ae3f5b`.
  - `20261207001900_inventory_batch_fifo_and_expiry_guards.sql`: `8cd426f1c59188ae6f98cc64090feada794f6cdf`.
  - `20261207002000_manual_inventory_inward_batch_tracking.sql`: `0972595a1a7dae85faec06564b987c8460473c1d`.
- All three are recovered repository-side SQL sources, byte-identical at the Git blob level. The first two deletion commits and third deletion commit are linked to their respective source blobs; no SQL reconstruction was needed.
- This does **not** recover any of the 39 live-only migration originals. Live-only recovery remains **0/39**. The 3 files are repository candidates and must not be misreported as live-only recovery.
- Updated PR #9 audit document with branch, commit and blob evidence. Audit branch commit: `c3d2ae34ca0100fd9b9d1b84e73f0f27af162199`.
- No migration files recreated, renamed, cherry-picked, replayed or applied. No live DB writes or deployment changes.
- Next DB-01 step: inspect the full `feature/supplier-procurement-regression-tests` migration directory and its PR ancestry for additional SQL candidates, then resume targeted source recovery for the exact 39 live-only identifiers. Semantic reconciliation and live repair remain blocked.

### DB-01 — full current-branch scan update — 11 Dec 2026
- Scanned all 47 currently exposed repository branch migration trees against the 39 live-only normalized names.
- Located one exact-name candidate: `private_document_counter_access_review`, live history version `20261207080518`; candidate file `supabase/migrations/20261207001300_private_document_counter_access_review.sql`.
- Found on `feature/supplier-workspace-foundation` and `main`; blob `4e9c57ecc7c41780b04a8319c903d09750d0ca52`; added by commit `3d3fc73a37eeb076b141c2a45305a0c4753de101`.
- Candidate body disables RLS on `private.lokli_document_counters` and revokes table privileges from public/anon/authenticated.
- Classification remains candidate only: live history metadata does not expose executed SQL, so deployed-source identity and semantic equivalence are unverified.
- 38/39 live-only names have no exact normalized-name file in current branch snapshots. This does not exhaust deleted-file history, unexposed refs, backups or deployment artifacts.
- Fully verified live-original SQL: 0/39. One candidate located; do not count it as confirmed deployed source.
- The three recovered inventory SQL blobs remain repository-side sources, not live-only originals.
- No migrations recreated, renamed, replayed or applied; no live DB or deployment state changed.


### Live Supabase read-only production-readiness snapshot — 11 Dec 2026

Project `lokli-dev` (`bfjbotflpnpaxqdobjwv`) is currently `ACTIVE_HEALTHY`, PostgreSQL 17.12. Read-only checks returned:
- Live migration history: **209** entries (consistent with the earlier snapshot count).
- Database table inventory: **132** tables across `auth`, `vault`, `storage`, `realtime`, `public`, `supabase_migrations`, `cron`, and `private`.
- All inspected `public` tables have RLS enabled. This is a useful baseline control, not proof that each policy is correct.
- Supabase issue checks: no findings at `critical` severity; warning-level findings include 4 anon-executable SECURITY DEFINER functions, 83 authenticated-executable SECURITY DEFINER functions, 1 leaked-password protection setting disabled, 1 RLS policy init-plan performance finding, and 2 multiple-permissive-policy findings. These counts are advisory findings and require function-by-function intent/authorization review; do not treat all SECURITY DEFINER findings as confirmed vulnerabilities.
- The live definitions of `get_lokli_marketplace_store_catalog(uuid)` and `get_lokli_marketplace_store_catalog_v2(uuid)` are SECURITY DEFINER, executable by `anon` and `authenticated`, and return exact `available_quantity`. The two public store-list functions are also anon-callable SECURITY DEFINER functions.
- This is a confirmed live API contract gap against the exact-stock privacy requirement: exact marketplace stock remains available through public catalogue RPC results. PR #13 (`security/hide-exact-marketplace-stock-2026-12-11`) already contains the intended fix and regression test, but it remains open/unmerged and its migration is not reflected in the live database. Do not claim the fix is deployed. Treat this as a release blocker until the change is reviewed, merged through the approved process, applied to a controlled staging target, and verified against the live API contract.
- The private table `private.lokli_document_counters` has RLS disabled but only the `postgres` role has table privileges in the inspected ACL. This alone is not evidence of public exposure; keep it under least-privilege review.

No database writes, migration applications, setting changes, deployments, or user-data changes were performed during this snapshot. The source recovery candidate `private_document_counter_access_review` is still not proven byte-identical to the SQL executed live.

**Production-readiness decision remains BLOCKED.** The immediate next security work is to validate PR #13's exact grants and return schema in isolated CI/staging, then review the remaining SECURITY DEFINER RPCs for least-privilege grants and tenant/store authorization. Migration lineage, dual identity, staging setup, and UAT remain separate blockers.


### PR #13 marketplace stock-privacy review — 11 Dec 2026
- PR #13 head inspected: `925bb822b52b187cc32a8b51744036d562ac83f4`; open, draft, mergeable.
- CI at this exact head: Type-check/tests/build **passed**; Supabase migration/procurement DB tests **passed**; Vercel preview comments **passed**; Supabase Preview job **skipped**. CI green does not mean the migration is applied to live Supabase.
- Patch correctly removes exact quantity from the v2 public marketplace response and displays generic “In stock”; cart add remains server-side validated through `add_lokli_cart_item`.
- Additional compatibility/security gap identified: the patch revokes `anon` from legacy v1 `get_lokli_marketplace_store_catalog(uuid)` but explicitly preserves execution for the broad `authenticated` role. The original v1 RPC returns exact `available_quantity`; authenticated role is not a retailer-only database role. A signed-in customer may therefore still call the legacy v1 RPC directly unless an additional server-side authorization guard exists.
- Current inspected `NativeMarketplaceSection` uses v2; repository-wide code-search endpoint returned no usable results, so absence of all v1 callers is not proven.
- Posted review comment to PR #13 (comment ID `7618706894`) requiring either proof/enforcement of retailer-only v1 access or revocation plus migration of legitimate callers, and an authenticated-customer regression test.
- **PR #13 remains a release blocker** until this question is resolved. No PR merge, code modification, migration application, or live DB write performed.


### Follow-up: live anonymous SECURITY DEFINER function inventory — 11 Dec 2026
A fresh read-only query enumerated all public SECURITY DEFINER functions executable by `anon` on live project `lokli-dev`. Exactly four were returned:
1. `get_lokli_marketplace_store_catalog(uuid)` — returns exact `available_quantity`.
2. `get_lokli_marketplace_store_catalog_v2(uuid)` — live definition also returns exact `available_quantity` (plus image and offer timestamp).
3. `get_lokli_marketplace_stores()` — returns active retailer store names and location/address fields.
4. `get_lokli_marketplace_stores_v2()` — returns active retailer store names and location/postal-code fields.

All four set an empty search_path and fully qualify table references. This is a positive SQL name-resolution hardening control, but it does not remove the need to review returned data and authorization. Store-list RPCs appear consistent with public local-store discovery, subject to product confirmation that displayed store addresses are intended to be public. The two catalogue RPCs are the confirmed exact-stock disclosure concern.

This query confirms the live v2 function has not yet received PR #13's no-count replacement. PR #13's CI passes at its head, but Supabase Preview was skipped and no live migration was applied. The authenticated legacy-v1 grant gap remains separately recorded in the PR review comment.

No database changes or migrations were applied.


### AUTH-04 authenticated SECURITY DEFINER inventory and delivery authorization follow-up — 11 Dec 2026
- Fresh live catalog query: **83** public SECURITY DEFINER functions are executable by `authenticated`; **4** of those are also executable by `anon` (the four marketplace/store discovery RPCs previously enumerated).
- All 83 were enumerated by signature/result/grant. Targeted source-definition inspection sampled customer cart/address/checkout, order timeline and delivery, Khata, retailer customer/supplier/report, team/invitation/member management, inventory and POS/payment paths.
- Positive controls observed in sampled definitions:
  - Customer cart/address/checkout functions bind reads/writes to `auth.uid()` and the caller's own cart/address/order records.
  - Store-scoped customer, Khata, supplier, reporting and cash/POS functions use store permission checks.
  - `private.has_store_role` verifies both active store membership and active organization membership; `private.has_store_permission` also rejects suspended stores/organizations and maps each permission to allowed roles.
  - Organization member listing/management and ownership transfer check active organization role and constrain target membership to the supplied organization.
  - All sampled SECURITY DEFINER definitions set an empty search_path and qualify schema references.
- New concrete read-path gap found in live `get_lokli_order_delivery_batches(uuid)`: after requiring authentication, it permits access when the caller has `orders.manage` OR a batch row still names them as `delivery_assignee_user_id`. The assigned-user branch does not re-check active non-viewer store membership or active organization membership. A former/suspended assignee whose old assignment remains may still read batch/order delivery context through this RPC.
- PR #14 already adds current store-membership checks for delivery completion and proof-storage upload/read/delete policies, but does not update this batch-read RPC. CI at PR #14 head `d52b5441eb52d00a3daba75c76f6c53d152075e3`: type-check/tests/build **passed**; Supabase migration/procurement DB tests **passed**; Supabase Preview **skipped**.
- Posted follow-up comment on PR #14 (comment ID `7619703869`) requesting the read-path membership check and regression test. Also noted `assign_lokli_order_delivery` checks active store membership/non-viewer role for assignees but does not explicitly require active organization membership; align with `private.has_store_role`.
- This is a static/live-definition authorization finding, not an observed exploit. No live data changed, no migration applied, no PR merged.
- Remaining 83-function review is not complete: the current pass is inventory plus targeted sampling, not a claim that every function's business authorization has been exhaustively proven.


### PR #14 delivery-assignee read-path remediation added — 11 Dec 2026
- Added migration `supabase/migrations/20261211133000_revalidate_delivery_batch_read_and_assignment.sql` to PR #14 branch `security/revalidate-delivery-assignee-membership-2026-12-11`.
- The batch-read RPC now requires current active, non-viewer store membership AND active organization membership for the assigned-user branch; managers with current `orders.manage` permission retain access.
- Delivery assignment now requires the selected assignee's active store membership, non-viewer role, and active organization membership.
- Added static function-definition regression assertions and behavioral pgTAP coverage for active assignee read success and suspended former-assignee read denial.
- Latest PR #14 head: `98dac4aae5e5a054d97dfc782f62649ae275423e`. A PR comment records the change and validation status.
- At the exact latest head, Supabase Preview is **skipped** because no Supabase Branch is associated with this Git branch. No GitHub Actions workflow run/check for type-check/build/database tests was returned yet. Therefore these latest additions are **not yet CI-verified**. Earlier PR #14 head had passed type-check/build and DB tests, but that result does not carry over to this newer head.
- No live migration, database write, deployment or merge performed. This remediation remains pending isolated migration replay and test execution.


### PR #14 delivery membership hardening — CI result and correction, 11 Dec 2026
- Follow-up migration 20261211133000_revalidate_delivery_batch_read_and_assignment.sql also rejects assigned-user access/assignment when the linked retailer organization or store is suspended, and requires retailer organization type.
- Added behavioral regression assertions for suspended organization and suspended store.
- CI for commit 46637b7b1fae93fc0519f39e2b623505143a5f06 / merge candidate 50b245f1ca209fcb6ac8beaaf0a6a5110635e165: TypeScript, application tests and build passed; full empty-database migration replay passed; database security regression tests failed because three SQL test calls had malformed dollar quoting. The log identifies the parser error in commerce_order_delivery_security.test.sql; it is a test-source syntax failure, not a migration replay failure.
- Corrected all three calls to use $$select ...$$ in commit 582fb35dff08f7e0151f53e277a3c4ee31cceefe. This corrected commit is awaiting a new CI run; do not mark its expanded assertions passed yet.
- PR #14 remains open/unmerged. No live migration or deployment.

### Inventory batch provenance cross-check — 11 Dec 2026
- Fresh live definition review confirms record_lokli_inventory_movement is executable by authenticated and its current live body permits direct generic inward, positive adjustment, and return stock increases without requiring a matching inventory batch/inspection record.
- This is not a new duplicate work item: existing PR #18 explicitly implements batch-backed inward and rejects generic customer-return movements; PR #19 extends batch provenance to positive physical-count adjustments.
- PR #18 and PR #19 are still open/unmerged. Therefore the reviewed fixes are not present in the live database. PR #18 reports CI green at its documented head; PR #19's own latest documented head had no CI run at that time. Keep PR #19 verification separate and do not infer PR #18's CI result validates PR #19.
- No live database writes, migrations, stock movements, merge or deployment performed.


### PR #19 positive inventory adjustment provenance — CI verified, 11 Dec 2026
- Rechecked PR #19 exact head `5ee174ee1c146b522f28861fbd6c85a686e5bd66` against integration base `0628e649a7d98c3e9b6dedeb5c4c1cbaf7a9bb28`; branch is 12 commits ahead and 0 behind. The change set includes the PR #18 batch-backed inward migration plus the positive-adjustment guard, atomic batch-adjustment RPC, UI capture fields and database/component regression tests.
- GitHub Actions run `48726979444` on this exact head completed successfully: both application/type-check/build and isolated Supabase migration replay/database security test jobs passed.
- This verifies repository code and a clean isolated migration replay only. PR #19 remains draft/open/unmerged; no live database migration, live stock adjustment, deployment or staging/UAT occurred. The live generic inventory movement RPC therefore remains unchanged until a reviewed release is applied.


### PR #19 post-CI deep review — positive return movement remains open, 11 Dec 2026
- After confirming both CI jobs passed on exact PR #19 head `5ee174ee1c146b522f28861fbd6c85a686e5bd66` (run `48726979444`), reviewed the full updated movement function rather than relying on test status alone.
- Found an uncovered positive-stock path: `p_movement_type = 'return'` still increases `store_inventory.on_hand_quantity` without a batch reference, quarantine, inspection or disposition check. The new guards cover `inward` and positive `adjustment`, not `return`.
- Queried live SECURITY DEFINER function definitions that call `record_lokli_inventory_movement`. The inspected `manage_lokli_store_order` uses reservation/release; no internal caller using movement type `return` was found in the live function definitions inspected. This does not exclude external clients.
- Posted PR #19 comment `7623236622`: require either deny generic return posting until a controlled returns intake exists, or implement quarantined, inspected, batch-backed returned stock. Returned stock must not become saleable automatically.
- PR #19 CI success remains valid for its exact tested head, but this uncovered path means the generic positive-stock provenance objective is not fully closed. PR remains open/unmerged; no live changes.


### PR #14 second CI failure and exact test-source correction — 11 Dec 2026
- CI run `48799927873` on commit `582fb35dff08f7e0151f53e277a3c4ee31cceefe`: TypeScript, app tests and build passed; all migrations replayed successfully from an empty isolated database; DB regression suite failed in test cases 5–6 because two SQL strings opened with `$$$` instead of `$$`.
- Inspected the exact test file and found the two remaining triple-dollar opening delimiters. Corrected only those delimiters in commit `c0940e0707546367b0c062cf21c120116aaad535`; verified no `$$$` remains and the number of `$$` delimiter tokens is even (26).
- The corrected commit is awaiting a new workflow run. Database regression suite remains unverified until that run completes. No migration changes, live DB writes or deployments.


### PR #14 corrected CI run — both jobs passed, 11 Dec 2026
- Fresh workflow run `48800367137` on exact corrected commit `c0940e0707546367b0c062cf21c120116aaad535` completed successfully in both jobs: TypeScript/application tests/build and isolated Supabase migration replay/database security regression suite.
- This supersedes the prior failed DB-test run `48799927873` on parent commit `582fb35dff08f7e0151f53e277a3c4ee31cceefe`. The corrected SQL test delimiters are now verified by the full suite.
- Scope remains isolated CI only. No live Supabase migration, staging/UAT, production deployment, PR merge or data mutation occurred. PR #14 remains open/draft pending full review and controlled staging validation.

### PR #13 live v1 catalogue grant recheck — authenticated exact-stock exposure confirmed, 11 Dec 2026
- Read-only query of live function definitions and grants confirms `public.get_lokli_marketplace_store_catalog(uuid)` is executable by both `anon` and `authenticated`, and its return shape contains exact `available_quantity`.
- PR #13 migration only revokes `anon` from v1 and explicitly retains the `authenticated` grant. `authenticated` is not a retailer-only database role. The v2 RPC is the no-exact-quantity public contract, but the legacy v1 authenticated path remains callable unless a separate server authorization layer is proven; no such enforcement is established by the RPC definition.
- Posted PR #13 follow-up comment `7623285147`: remove/restrict authenticated v1 execution, prove/migrate legitimate retailer callers to a protected endpoint, and add authenticated-customer regression coverage. Live database remains unchanged; PR #13 is not release-ready.


### Inventory batch-consumption trigger cross-check — 11 Dec 2026
- Follow-up live catalog inspection found `inventory_movements_consume_batches` on `inventory_movements`, invoking `private.consume_lokli_inventory_batches()`. It consumes FIFO/FEFO-ordered batch quantities for negative `sale` and `fulfilment` movements, records `inventory_batch_consumptions` with unit-cost snapshots, and records any unmatched quantity as `batch_untracked_quantity`. The expiry guard separately blocks sale/fulfilment against expired stock and reservations beyond valid stock.
- This trigger is why the POS/order fulfilment functions' direct aggregate stock decrement does not by itself prove batch consumption is missing: their movement inserts fire the batch-consumption trigger. Do not duplicate or replace this existing mechanism without a separate defect.
- The trigger returns immediately for non-negative movements, so it does not create batch provenance for positive `return` movements. This independently reinforces the PR #19 return-path blocker: generic positive returns must not silently become saleable stock.


## Indian competitor benchmark and Lokli product-gap audit — 2026-12-11

- Added `docs/product/INDIAN_GROCERY_COMPETITOR_GAP_AUDIT_2026-12-11.md`.
- Benchmarked public MARG/MargBooks, GOFRUGAL, ONDC and public reporting on Blinkit, Zepto, Instamart, BigBasket, JioMart and other quick-commerce players.
- Core product decision: Lokli is a local-mart operating system plus nearby-store discovery/order experience, not a capital-intensive dark-store clone.
- Existing integration-candidate code already contains POS search/barcode input, weighted-unit quantity handling, split tender, Khata credit, inventory batches/expiry, manual purchase orders, substitution, WhatsApp deep links, delivery batches, COD collections, refunds register, GST/stock/Khata reports and loyalty surfaces. These are source-presence findings, not end-to-end UAT acceptance.
- Confirmed gaps are prioritized in the audit: P0 marketplace exact-stock RPC exposure, returns/physical restock vs refund separation, COD receipt allocation/payment reconciliation, identity/migration/staging blockers, and resource-state authorization; P1 PO-GRN-invoice variance/costing, scanner/scale UAT, stock concurrency, realistic delivery estimates, WhatsApp API boundary and GST/accounting claim verification; P2 loyalty issuer correctness, retention and reliable demand forecasting; P3 chain replenishment and ONDC integration.
- Do not duplicate existing modules. Extend existing components/RPCs and transaction ledgers only after route/schema/test inventory. Keep offline POS disabled until durable idempotent offline queue design exists. Keep online gateway disabled until full payment lifecycle is complete.
- No product code, schema, live DB, production data or deployment settings changed by the competitor audit.
- PR #45 team resource-state remediation latest head `85642ec649da95b586d35c72ea4e50a7f84b0818`: CI run `48826513888` passed both app/build and isolated Supabase migration/database test jobs. PR remains draft/open/unmerged; staging/live validation outstanding.
