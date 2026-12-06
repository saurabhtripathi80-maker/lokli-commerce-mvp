# Phase 10B — Supabase client dependency foundation

Date: 2026-12-06
Branch: `feature/supabase-auth-foundation`

## Implemented

- Added the exact dependency `@supabase/supabase-js@2.120.0` to `package.json`.
- Regenerated `pnpm-lock.yaml` using the repository's pinned pnpm 10.4.1 through a GitHub Actions workflow.
- Lockfile generation used `pnpm install --lockfile-only --ignore-scripts --no-frozen-lockfile`; package lifecycle scripts were not run.
- Verified the lockfile importer records `@supabase/supabase-js` with specifier and resolved version `2.120.0`.
- Added a narrowly scoped lockfile-refresh workflow for pushes to `feature/supabase-auth-foundation` that change `package.json`. It grants only repository contents write permission, checks out only the feature branch, and commits only the generated lockfile.

## Not implemented yet

- No Supabase browser client has been imported into the application.
- No signup, login, logout, email confirmation, session refresh, or role-routing UI is connected.
- Manus authentication remains the existing app authentication path.
- No Supabase Auth test users or store fixtures have been created.
- The Supabase identity Edge Function remains an identity-verification endpoint, not a login bridge.

## Verification status

- Lockfile refresh workflow completed successfully after correcting its pnpm setup to read the version from `package.json#packageManager`.
- The earlier CI attempt ran before the lockfile refresh and failed at frozen-lockfile installation because the dependency specifier had not yet been added to the lockfile. Type-check, tests, and build were skipped in that attempt.
- A fresh CI run and the Vercel deployment for the lockfile-updated branch must pass before proceeding with application imports and auth UI.

## Security boundaries

- Only the Supabase publishable key is intended for browser use.
- No service-role or secret key is placed in browser code or Vercel public environment variables.
- Supabase UUID identity must remain separate from the legacy numeric Manus/MySQL user identity until an explicit, verified bridge is implemented.
- The old Vercel project `lokli-commerce-mvp` is outside this development scope. The active Vercel project is `lokli-ecommerce-mvp`.
