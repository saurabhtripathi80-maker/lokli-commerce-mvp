# Lokli Day 3–4 — follow-up Admin authorization findings

Date: 2026-12-14
Branch: `feature/supabase-unified-auth-no-manus-2026-12-14`
Scope: read-only live Supabase inspection and branch source audit. No live writes, grants, migrations, merges, or deployments.

## Confirmed helper relationship

The two helper names are not two independent authorization stores:

- `private.is_platform_admin()` is the underlying `SECURITY DEFINER` SQL function.
- It uses an empty `search_path`, is owned by `postgres`, and currently returns true only when `auth.uid()` is non-null and the matching `public.profiles` row has `role = 'admin'` and `account_status = 'active'`.
- `public.is_lokli_platform_admin()` is a `SECURITY INVOKER` SQL wrapper that simply calls `private.is_platform_admin()`.
- The live ACL inspection showed EXECUTE for `authenticated` on both functions and no explicit PUBLIC execute grant in the reported ACL.

Therefore both helper names resolve to the same profile-role authority. The wrapper does not add a private grant registry, grant provenance, revocation audit, or verified legacy identity link.

## Route-boundary finding

The three Supabase catalogue Admin components call `public.is_lokli_platform_admin()` directly from the browser:
- `SupabaseAdminCatalogueReview`
- `SupabaseAdminCatalogueImport`
- `SupabaseAdminCatalogueImportReview`

These components have their own profile-role check. In `client/src/App.tsx`, the corresponding `/admin/catalogue` routes are declared separately from the `AdminRouteGate` wrappers used for `/admin` and `/admin/controls`. The catalogue operations also depend on database RLS and narrowly granted RPCs; their browser check is not a replacement for database authorization.

The main Admin workspace still calls legacy `trpc.auth.me`, starts the legacy `startLogin('/admin')` flow when unauthenticated, and its platform API continues to use legacy `adminProcedure`. The application therefore currently has two Admin authentication paths:
1. legacy Manus/MySQL Admin gate for the main Admin workspace and legacy platform APIs;
2. Supabase Auth plus active profile-role helper for catalogue Admin routes.

This split must be deliberately unified only after the private grant model and legacy identity verification are complete. Do not simply wrap catalogue routes in the legacy gate or remove their database checks as a shortcut.

## Current live identity evidence

A fresh read-only query of `public.profiles` returned exactly one profile: role `customer`, status `active`. It returned zero Admin profiles. This does not establish who the existing legacy Admin is and cannot be used to infer a Supabase UUID for that person.

## Security and implementation consequence

- Do not promote the current customer profile.
- Do not infer identity by email, phone, display name, or user-editable metadata.
- Do not remove Manus OAuth or switch the main Admin route to Supabase yet.
- Do not add a runtime grant lookup against a table that does not exist.
- Keep both existing authorization paths fail-closed while implementing a private, auditable grant registry and verified identity link through the supported migration workflow.
- The catalogue database RLS/RPC checks must remain in place and be covered by tests independently of route-level UI gating.

## Verification checkpoint (latest recheck: 2026-12-14)

- Feature branch `feature/supabase-unified-auth-no-manus-2026-12-14` is 25 commits ahead of base `feature/workspace-anchor-supabase-preview-2026-12-12` and 0 behind.
- Latest commit: `2e01cd92349564bde88bf04c47424425665ddac2` (`docs(auth): record preview Supabase environment fix`).
- GitHub Actions run #2461 (`49215448284`) on that exact commit completed successfully. Both jobs passed: application type-check/tests/build and isolated Supabase migration replay/database security tests. Every listed step in both jobs completed successfully.
- Vercel deployment `dpl_DZ97wCrsCSSgLkHxmGzbevFAyu4P` for that exact branch and commit is `READY` as a Preview deployment. Preview URL: `https://lokli-ecommerce-f5jn1ra40-saurabhtripathi80-1991s-projects.vercel.app`.
- A recent Vercel runtime-error query for this deployment returned no matching error/fatal log records in the requested 30-minute window. This is not an application login test and does not prove there were user requests.
- Direct page inspection through the available web reader was unavailable, and no authenticated Customer/Retailer/Supplier/Admin E2E session was performed.
- No matching PR was found for this branch in the latest branch-name search.
- No live database change, Admin grant, role promotion, merge, OAuth removal, or production deployment was performed.

## Day 3–4 exit status remains

The audit and safe design work are complete; the actual Admin cutover is not. Required blockers remain: supported CLI-generated migration workflow, private grant registry migration and local replay, independently verified legacy Admin identity-to-Supabase UUID link, server-side grant resolver, regression tests for both Admin paths, and end-to-end staging verification with a legitimate Admin test identity.


## Preview Supabase configuration diagnosis and correction

The deployed client reads exactly these browser-safe Vite variables in `client/src/lib/supabase.ts`:
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`

The Vercel project `lokli-ecommerce-mvp` previously had these values scoped to other preview branches (including the older `feature/supabase-auth-foundation` and workspace-preview branches), but neither variable was scoped to the current branch `feature/supabase-unified-auth-no-manus-2026-12-14`. Since Vite embeds `VITE_*` values at build time, this branch's preview bundle was built without them. That directly explains the Customer configuration message and the shared AuthPage "Sign-in is not configured" state seen by Retailer/Supplier.

A branch-specific Vercel Preview configuration was added for the current feature branch:
- `VITE_SUPABASE_URL` points to the existing Lokli development Supabase project.
- `VITE_SUPABASE_PUBLISHABLE_KEY` uses the existing public publishable key (not a service-role/secret key).
- Both variables are Preview-only and branch-scoped to this feature branch; Production settings were not changed.

The deployment that was READY immediately before the environment-variable correction may still contain the old build-time environment. A fresh preview build after this commit is required to validate the corrected bundle. Do not treat a READY deployment created before the env update as proof that the variables were embedded.

The same shared Supabase auth provider is mounted above all routes in `client/src/main.tsx`; Customer, Retailer, and Supplier all depend on it. Therefore the missing branch-specific build variables explain all three symptoms without introducing separate credentials per workspace.

No login credentials were entered or tested. End-to-end login still requires a legitimate test account and a fresh deployment after the environment update.


## Current consolidated verification — 2026-12-14 (PR #50 checkpoint)

This section supersedes earlier "latest recheck" statements above where the recorded commit, CI run, PR state, or Preview URL differs. Earlier entries are retained as historical checkpoints.

- Current feature branch head at this checkpoint: `252cbd97d81d6f75a0a427e6eb1aefcec87bf05f`.
- Draft PR #50 is open against `feature/workspace-anchor-supabase-preview-2026-12-12`: https://github.com/saurabhtripathi80-maker/lokli-commerce-mvp/pull/50
- PR-triggered GitHub Actions run #2463 (`49217204846`) completed successfully. Both jobs passed: `Type-check, tests and build`, and `Supabase migrations and procurement DB tests`. The database job started isolated local Supabase, replayed every existing migration from an empty database, and ran the database security regression tests.
- Vercel Preview deployment `dpl_BzvFqMbhWN2Sgc2tBa8coEKLQPHn` is `READY` for this branch and head commit. Preview URL: https://lokli-ecommerce-1gh9s2eoj-saurabhtripathi80-1991s-projects.vercel.app
- Latest Preview fetch returned HTTP 200 for both `/` and `/customer`. This is route delivery verification only, not authenticated application E2E.
- PR #50 currently has no review threads or submitted reviews at this checkpoint.

## Day 3–4 exit decision — still blocked, not complete

CI success and a READY Preview do not establish authenticated or authorized operation. The following work remains mandatory before Day 3–4 can be accepted:

1. Establish a trusted, independently verifiable link between the existing legacy Admin identity and that person's Supabase Auth UUID. Never infer this link from email, phone, display name, or user-editable metadata.
2. Implement the private, auditable platform Admin grant registry and server-only grant resolver using the supported Supabase CLI migration workflow. Fail closed; do not grant the current customer profile Admin.
3. Migrate the main Admin route and all Admin-protected APIs only after the identity/grant model is verified. Preserve catalogue RLS and RPC checks.
4. Migrate remaining legacy-protected routes while preserving store, organization, and role boundaries.
5. Add and pass tests for no self-promotion, legacy-only/Supabase-only access boundaries, grant revocation, cross-store/org denial, login/logout/session refresh/expired sessions, and all three user workspaces plus Admin.
6. Retire Manus OAuth and legacy auth context only after no protected route depends on them and the full regression suite passes.

No live database write/migration, Admin grant, role promotion, auth configuration/secret change, PR merge, or Production deployment was performed for this checkpoint. Keep PR #50 in Draft until the above gates are satisfied.


## Additional live profile privilege verification — 2026-12-14

A read-only inspection of the live `lokli-dev` project checked both RLS policies and PostgreSQL column-level privileges for `public.profiles`:

- RLS is enabled. The `profile_select_own` and `profile_update_own` policies scope a signed-in user to the row where `id = auth.uid()`.
- The `authenticated` role has SELECT on profile fields, including `role` and `account_status`, but its UPDATE column grants are limited to `avatar_path`, `full_name`, `phone`, and `updated_at`.
- There is no UPDATE column grant for `role` or `account_status`. Therefore the normal authenticated Data API update path cannot self-promote a profile or activate a suspended account, even though the row-level UPDATE policy is scoped to the user's own row.
- The live function definitions remain unchanged: `private.is_platform_admin()` is `SECURITY DEFINER` with an empty search path and currently authorizes only an active profile whose role is `admin`; `public.is_lokli_platform_admin()` is a `SECURITY INVOKER` wrapper.
- This is a useful verified guardrail, not the intended final Admin model. There is still no private grant registry or independently verified legacy-identity link. Existing admin authorization remains split between the legacy main Admin/API path and the Supabase profile-role catalogue path.

This check was read-only. No profile, role, account status, grants, schema, or function was changed. The future migration must preserve the no-self-promotion guarantee and add auditable server-managed grants without exposing the private registry to browser roles.


## Live Supabase Security Advisor review — 2026-12-14

The live Security Advisor returned these categories during this read-only checkpoint:

- **7 public tables with RLS enabled and no policies.** This is deny-by-default for API row access, not automatically a defect. Their intended server/RPC-only use and grants must be confirmed before changing policies.
- **4 public SECURITY DEFINER marketplace read RPCs callable by `anon`.** The definitions were inspected. They use an empty `search_path` and return only published/available products or active retailer store directory fields, filtered to active stores and active retailer organizations. This appears to be the intentional public customer marketplace read surface. Keep it narrowly scoped and add explicit regression tests; do not revoke it blindly.
- **83 public SECURITY DEFINER RPCs callable by `authenticated`.** The Advisor category is a warning, not proof that each function is exploitable. These functions implement the app's authenticated workflows; each must be reviewed for caller identity, tenant/store scope, input validation, fixed search path, and execute grants. No blanket revoke or security-mode conversion was performed because that could break core customer/retailer/supplier operations.
- **Leaked-password protection is disabled** in Supabase Auth. This is a project Auth setting and was not changed during this branch-only/read-only work.

This Advisor pass surfaced a follow-up security-review queue; it does not justify claiming every warning is a vulnerability or that the entire database is security-clean. Keep the marketplace RPCs as a deliberate public surface, review authenticated privileged RPCs individually, and evaluate the Auth setting change separately with approval and login regression tests.

No live database or Auth configuration was changed by this review.


## Clean-install profile policy drift — repaired on branch (2026-12-14)

The new database regression test initially failed on a clean local replay. Inspection identified the cause:

- `20261205000100_supabase_auth_foundation.sql` created profile policies under plural names.
- `20261205000200_profile_policy_deduplication.sql` then dropped those policies.
- The clean migration chain did not recreate the canonical singular own-row policies, while the live database had singular policies from a separate historical state. This was a real clean-install/live-schema drift, not a reason to weaken the test.

Repair committed on the feature branch:
- CLI-generated migration: `20261214054605_lokli_profile_own_policy_restore.sql`.
- Restores `profile_select_own` and `profile_update_own` policies using `auth.uid()` and the profile row ID.
- Resets table grants, gives authenticated users SELECT plus UPDATE only on `full_name`, `phone`, `avatar_path`, and `updated_at`; `role` and `account_status` remain non-updatable by authenticated users.
- Added `supabase/tests/profile_role_self_promotion_security.test.sql` with six assertions.

Verification on commit `2124b0b71dd59dee145c65fa560013b75cd242d3`:
- CI run #2481 (`49222047472`) passed both application and database jobs.
- Clean local Supabase migration replay passed from an empty database.
- All 15 database test files and 260 assertions passed; the new profile role self-promotion test passed.
- Vercel Preview was READY; root, `/customer`, `/retailer`, `/supplier`, and `/admin` returned HTTP 200. These are route-delivery checks only, not authenticated E2E.

The migration is committed and CI-verified but has not been applied to the live Supabase project. The Admin grant registry, trusted legacy-to-Supabase identity link, main Admin/API cutover, remaining legacy route migration, authenticated E2E, and Manus OAuth retirement remain incomplete. Do not change the existing Admin authorization gate until those blockers are resolved.


## Admin login deployment error — 2026-12-14 follow-up

The current Admin gate in `client/src/App.tsx` still calls `startLogin("/admin")` from `client/src/const.ts`. That helper requires both `VITE_OAUTH_PORTAL_URL` and `VITE_APP_ID`; when either is absent it returns `false`, producing the visible message:

> Platform Login is not configured in this deployment. Please check the OAuth portal URL and App ID settings.

A read-only Vercel environment-variable inventory for project `lokli-ecommerce-mvp` and branch `feature/supabase-unified-auth-no-manus-2026-12-14` showed the two Supabase browser settings (`VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`) but no legacy OAuth portal/App ID variables. This explains the exact deployment error. The inventory was read without decrypting values.

The current branch Preview deployment is READY at:
`https://lokli-ecommerce-epz55mf2w-saurabhtripathi80-1991s-projects.vercel.app`
It is built from code commit `2124b0b71dd59dee145c65fa560013b75cd242d3`. A READY deployment proves build/deploy status only, not Admin login.

Do not resolve this by adding Manus OAuth environment variables: that would restore the legacy dependency rather than complete the approved Supabase migration. Do not change `AdminRouteGate` to accept any Supabase user or a client-provided role. The current live Supabase evidence still shows one active customer profile and no Admin profile; no verified legacy Admin ↔ Supabase UUID mapping or private grant registry is yet available. Therefore Admin login cannot safely be cut over until the private, auditable grant/link model is implemented and the existing authorized Admin identity is verified.

Latest CI recheck: workflow run `49222386816` completed successfully. Both the app type-check/tests/build job and isolated Supabase migrations/database security test job passed. This verifies the code/migration test suite, not Admin E2E authentication.

No Vercel environment values, live Supabase data, role grants, migrations, OAuth settings, merge, or production deployment were changed.
