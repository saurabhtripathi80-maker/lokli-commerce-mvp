# Supabase Auth Integration — Phase 10 Preflight

## Active targets

- Supabase project: `lokli-dev` (`bfjbotflpnpaxqdobjwv`), region `ap-south-1`.
- Vercel project: `lokli-ecommerce-mvp` only.
- Git branch: `feature/supabase-auth-foundation`.
- The separate old Vercel project `lokli-commerce-mvp` is out of scope and must not be changed.

## Configuration completed

The following encrypted Vercel environment variables were created for Preview deployments scoped to `feature/supabase-auth-foundation`:

- `SUPABASE_URL`
- `SUPABASE_PUBLISHABLE_KEY`
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`

The publishable key is intended for public-client use. No Supabase secret/service-role key was requested, retrieved, or configured. Production and development targets were not changed.

## Runtime findings

The current app is a React + Vite SPA with a separate Express + tRPC server source tree.

- Browser tRPC calls target `/api/trpc`.
- Current server context authenticates only the legacy Manus session and produces a legacy MySQL/Drizzle numeric user.
- Current `protectedProcedure` and most existing commerce routers depend on that legacy user.
- The Vercel active project is configured as Vite/static frontend; repository currently has no root `api/` serverless entrypoint.
- The Express server starts listening directly from `server/_core/index.ts`; it is not currently exported as a serverless handler.
- Supabase schema uses `auth.users.id` UUID as canonical identity, which is incompatible with silently substituting a legacy numeric Manus user.
- Package currently has `jose` already, but does not include `@supabase/supabase-js`; `pnpm-lock.yaml` is committed.

## Required implementation sequence

1. Add Supabase Auth browser client using the official Supabase SDK, with session persistence and refresh handled by the SDK.
2. Add explicit sign-up/sign-in/sign-out UI and auth state provider. Do not make workspace selection itself an authorization mechanism.
3. Add a Vercel-compatible server API entrypoint for the existing tRPC router, preserving current OAuth and storage endpoints as needed.
4. Verify Supabase access tokens server-side; create a separate `authUser` context typed with Supabase UUID. Keep `legacyUser` distinct while legacy modules are migrated.
5. Add `supabaseProtectedProcedure` and request-scoped Supabase client that forwards the verified user's JWT so RLS remains authoritative.
6. Migrate business routes incrementally from MySQL numeric IDs to UUIDs. Do not let legacy procedures impersonate Supabase identities.
7. Test signup, email confirmation, login, token refresh, logout, unauthorized access, and cross-store RLS with dedicated test users.

## Why the full auth bridge is not marked complete

A safe complete bridge needs both the browser SDK and a real API runtime. The connected GitHub file API can commit text files but cannot regenerate the pnpm lockfile or run TypeScript/build tests. The connected active Vercel project is currently frontend-only, and no separate backend deployment service is connected. Therefore this phase records the environment preconfiguration and implementation contract; no login UI or authenticated business API is claimed complete.

## Safety constraints

- Never expose a Supabase secret/service-role key in browser code.
- Never use user-editable `user_metadata` as an authorization source.
- Never trust decoded-but-unverified JWT payloads.
- Never equate localStorage workspace role with authorization.
- Keep Manus OAuth temporarily available until Supabase Auth migration is tested and an explicit cutover is approved.
