# Lokli Phase 7D — Supabase Auth Implementation Preflight

**Status:** Preflight complete; code implementation deliberately held  
**Branch:** `feature/supabase-auth-foundation`  
**Backend:** Existing Supabase development project only

## Findings from repository inspection

1. The app is a React 19 + Vite SPA with an Express + tRPC backend.
2. `client/src/main.tsx` currently forwards the Manus session as a Bearer token (preview fallback) and sends the Manus cookie with requests.
3. `client/src/const.ts` starts the Manus OAuth portal flow.
4. `server/_core/context.ts` currently exposes only the legacy MySQL `User | null`.
5. `server/_core/trpc.ts` uses that legacy user for `protectedProcedure`, admin checks, and rate-limit identity.
6. `server/_core/sdk.ts` validates the Manus session and loads/upserts a numeric MySQL user.
7. `package.json` does not include `@supabase/supabase-js`; the committed pnpm lockfile must be updated together with any dependency change.
8. The existing build and test scripts are `pnpm build`, `pnpm check`, and `pnpm test`.

## Why implementation is held at this checkpoint

The repository editing connection can create/update source files, but it does not provide a checked-out working tree or a package-manager execution environment in this workflow. Adding a Supabase SDK import without installing and pinning the package and regenerating `pnpm-lock.yaml` would leave the branch unbuildable. Hand-editing a pnpm lockfile without running pnpm is unsafe.

The app's Vite runtime also needs its own environment configuration for:
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`

These are public client configuration values, not secret keys. A Supabase secret/service-role key must never be put in either Vite variable or any browser bundle. The current Manus hosting environment's variable configuration and preview origin have not yet been verified.

## Implementation design locked for the next executable step

- Add a pinned `@supabase/supabase-js` dependency and regenerate `pnpm-lock.yaml` using pnpm in the actual project workspace.
- Add a Vite browser client using the project URL and publishable key.
- Add a separate Supabase access-token verification path in Express. Verify the token against Supabase Auth's user endpoint (or a documented server-side verification method); do not trust a decoded token or a client-provided UUID.
- Extend tRPC context with a separate `authUser` identity while retaining `ctx.user` for legacy Manus/MySQL routes.
- Add a dedicated `supabaseProtectedProcedure`; do not change existing `protectedProcedure` globally in this step.
- For any new Supabase data route, use the caller's JWT for database requests so RLS applies. Do not use a service-role key for ordinary user requests.
- Add an isolated sign-up/sign-in test screen behind a development feature flag; do not make it the default login yet.
- Keep the Manus login and current routes intact until end-to-end tests pass.

## First implementation acceptance checks

- `pnpm check`, `pnpm build`, and `pnpm test` pass after dependency installation.
- Missing Supabase configuration disables the experimental auth path cleanly without breaking Manus login.
- New signup creates one profile with matching `auth.users.id`.
- Server rejects missing, malformed, expired, or revoked/invalid Supabase access tokens.
- Existing Manus protected routes continue to work unchanged.
- No secret/service-role key is present in Vite configuration or build output.

## No changes made

No dependency, lockfile, source code, environment variable, Auth provider setting, redirect URL, database migration, user record, or login flow was changed in this preflight.
