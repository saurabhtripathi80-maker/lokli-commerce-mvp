# Phase 10B — Supabase client and account sign-in foundation

Date: 2026-12-06
Branch: `feature/supabase-auth-foundation`

## Implemented

- Added exact dependency `@supabase/supabase-js@2.120.0` to `package.json`.
- Regenerated `pnpm-lock.yaml` using the repository's pinned pnpm 10.4.1 through GitHub Actions.
- Lockfile generation used `pnpm install --lockfile-only --ignore-scripts --no-frozen-lockfile`; package lifecycle scripts were not run.
- Verified the lockfile importer records `@supabase/supabase-js` with specifier and resolved version `2.120.0`.
- Added `client/src/lib/supabase.ts` as a lazy browser client using only `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`, with persisted sessions, automatic token refresh, URL session detection, and PKCE flow.
- Added `SupabaseAuthProvider` for session restoration and Supabase Auth state changes.
- Added `/auth` with email/password sign-in, full-name/email/password signup, email-confirmation messaging, and sign-out.
- Added sign-in entry points on the home page and workspace selection page.
- Kept Retailer and Customer workspace selection independent from account authorization. Admin remains a separate platform backoffice role.
- Retired the unused Manufacturer workspace page and updated navigation tests to the active Retailer, Customer, and Admin structure.
- Added a narrowly scoped lockfile-refresh workflow for pushes to `feature/supabase-auth-foundation` that change `package.json`. It grants only repository contents write permission, checks out only the feature branch, and commits only the generated lockfile.

## Security and product boundaries

- Browser code uses only the Supabase publishable key. No service-role or secret key is exposed to the browser.
- The Supabase account form establishes Supabase Auth identity only. It does not grant retailer membership, store access, admin privileges, or platform permissions.
- The current tRPC/Manus server context still authenticates the legacy Manus session. The Supabase JWT has not yet been bridged into a server-verified tRPC context.
- Existing Retailer and Customer pages remain sample-data previews. This sign-in implementation does not make their data live.
- Supabase UUID identity remains separate from legacy numeric Manus/MySQL user identity; no email-based account linking is performed.
- No Supabase Auth test user, retailer organization, store, or cross-store fixture was created.

## Verification

For commit `4517bfdc2620206aa0a211149196fbd6ad7e2cce`:

- GitHub Actions CI completed successfully.
- TypeScript check passed.
- All 16 test files passed.
- Vite application build and server bundle build passed.
- Build emitted non-blocking existing warnings about analytics placeholders, a large JavaScript chunk, and dependency/action deprecations.
- The matching Vercel deployment on active project `lokli-ecommerce-mvp` was still `QUEUED` at the time of this update; do not treat the new auth UI as live until that deployment reaches `READY`.

## Remaining work

1. Verify the Vercel preview deployment reaches `READY` and inspect `/auth` in the deployed app.
2. Test signup, email confirmation, sign-in, session restoration, token refresh, and sign-out using a dedicated test account.
3. Implement a request-scoped, server-verified Supabase JWT context separately from legacy Manus auth.
4. Integrate retailer onboarding and membership checks before treating retailer workspace access as live.
5. Add dedicated test organizations/stores and verify RLS isolation across two retailers and a customer.
6. Keep Manus login temporarily until the Supabase path and legacy API migration are verified end-to-end.

The old Vercel project `lokli-commerce-mvp` remains outside this development scope. The active Vercel project is `lokli-ecommerce-mvp`.
