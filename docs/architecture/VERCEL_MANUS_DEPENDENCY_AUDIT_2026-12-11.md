# Vercel / Manus Dependency Audit — 2026-12-11

## Scope and baseline

Read-only inspection of `integration/production-readiness-2026-12-10`. This audit records the actual integration-branch source state. It does not claim that the branch is deployed to Vercel or that these are the only references across every branch.

## Executive finding

Lokli is not yet fully detached from Manus. The codebase contains an active Manus OAuth/session implementation and a Manus-backed storage proxy, alongside a separate Supabase Auth client/provider. The current Vercel configuration is SPA-only and does not route requests to the Express/tRPC server.

**Do not delete Manus code or change the auth provider until the Supabase path is proven end-to-end and the data/API dependencies are migrated.**

## Verified references

| File | Verified behavior | Classification |
|---|---|---|
| `vite.config.ts` | Imports and installs `vite-plugin-manus-runtime`; configures Manus preview hostnames; adds a custom Manus debug collector and `/__manus__` log endpoint | Development / preview tooling |
| `package.json` | Declares `vite-plugin-manus-runtime` in devDependencies | Build-time dependency |
| `client/src/const.ts` | `startLogin()` builds an OAuth portal URL from `VITE_OAUTH_PORTAL_URL` and redirects to the portal | Active client login path |
| `client/src/main.tsx` | On unauthenticated tRPC errors calls `startLogin()`; reads `manus-cookie` from sessionStorage and forwards a bearer token | Active legacy auth coupling |
| `server/_core/oauth.ts` | Handles `/api/oauth/callback`, exchanges authorization code, retrieves user info, upserts user, issues session cookie | Active legacy OAuth callback |
| `server/_core/sdk.ts` | Calls Manus WebDev OAuth endpoints; signs/verifies app JWT sessions; resolves user identity from Manus; contains scheduled-task identity path | Active server auth implementation |
| `server/_core/types/manusTypes.ts` | Defines WebDev auth payload types | Legacy auth contract |
| `server/_core/storageProxy.ts` | Exposes `/manus-storage/*` and requests signed storage URLs from Forge using `BUILT_IN_FORGE_API_URL/KEY` | Active storage dependency if route is used |
| `server/_core/env.ts` | Reads `OAUTH_SERVER_URL`, `BUILT_IN_FORGE_API_URL`, `BUILT_IN_FORGE_API_KEY`, plus app/session values | Legacy environment configuration |
| `server/_core/index.ts` | Registers OAuth and storage routes, tRPC middleware, then starts a long-running Express listener | Current backend entrypoint |
| `server/db.ts` | Uses Drizzle MySQL2 adapter and `DATABASE_URL` | Separate database migration blocker |
| `client/src/contexts/SupabaseAuthContext.tsx` | Implements Supabase sign-in/sign-up/sign-out and calls `lokli-auth-context` Edge Function plus invitation RPCs | New auth path already present |
| `vercel.json` | Rewrites all paths to `/index.html` | SPA routing only; no API function mapping |

## Critical architecture gap

The frontend currently has two competing identity paths:

1. Supabase Auth state and authorization context.
2. Manus OAuth session cookie / bearer token used by the tRPC context through `sdk.authenticateRequest()`.

The presence of `SupabaseAuthProvider` does not prove that tRPC requests are authenticated using Supabase JWTs. The inspected `client/src/main.tsx` still includes the Manus session fallback, and the inspected server context calls the Manus SDK.

The existing Express server also uses MySQL/Drizzle. The presence of `@supabase/supabase-js` and Supabase Edge Function calls does not itself migrate the application data layer to Supabase PostgreSQL.

## Recommended migration sequence

### Gate 1 — Inventory and usage tracing (no removals)
- Search all branches and runtime paths for Manus/Forge environment variables, SDK calls, storage URLs, scheduled-task hooks, and preview-only behavior.
- Trace every frontend call that relies on the Manus session and every server procedure that reads the authenticated user.
- Trace every stored asset URL using `/manus-storage/` and identify its backing bucket/object.

### Gate 2 — Prove Supabase identity end-to-end
- Verify Supabase Auth sign-up, sign-in, refresh, sign-out and session restore.
- Verify the `lokli-auth-context` Edge Function validates the JWT server-side and resolves the correct user, organization and store memberships.
- Add a Supabase JWT verification layer for server API requests. Never trust a client-supplied role, organization ID or store ID.
- Test cross-store and cross-organization access denial, expired tokens, revoked sessions and unauthenticated public procedures.

### Gate 3 — Move backend execution to Vercel
- Choose and implement a Vercel-compatible API entrypoint for the existing Express/tRPC routes (or explicitly migrate route handlers).
- Ensure API routes are excluded from the SPA catch-all rewrite.
- Validate request body limits, file uploads, streaming, cookies, CORS, timeouts and scheduled jobs under Vercel function constraints.
- Deploy to a preview environment and run API/auth smoke tests before production.

### Gate 4 — Replace MySQL and Forge dependencies
- Migrate server data access from Drizzle MySQL2 to the verified PostgreSQL schema using a controlled, tested migration.
- Replace Forge storage proxy with Supabase Storage or another explicitly approved storage target; preserve object access controls and signed URL behavior.
- Migrate scheduled-task identity and any other Manus-only services to supported equivalents.

### Gate 5 — Retire Manus
- Only after all gates pass, remove Manus OAuth routes/SDK/types, `manus-cookie` handling, Forge storage proxy/configuration, and preview-only Vite plugin/debug code.
- Remove dependencies and environment variables only after a repository-wide reference scan and successful CI + preview E2E tests.

## Safe cleanup decision

No Manus code was removed in this audit. The OAuth SDK and storage proxy are active code paths, not proven-unused files. Removing them now could break sign-in, tRPC authorization, scheduled tasks or asset delivery.

The Vite debug collector and runtime plugin are development/preview tooling, but the runtime plugin may provide preview auto-login behavior. Its removal is deferred until the target local development and preview workflows are tested.

## Evidence inspected

- `vite.config.ts`
- `package.json`
- `vercel.json`
- `client/src/const.ts`
- `client/src/main.tsx`
- `client/src/contexts/SupabaseAuthContext.tsx`
- `server/_core/env.ts`
- `server/_core/index.ts`
- `server/_core/oauth.ts`
- `server/_core/sdk.ts`
- `server/_core/context.ts`
- `server/_core/storageProxy.ts`
- `server/_core/types/manusTypes.ts`
- `server/db.ts`

## Verification limits

- Source inspection only; no build, unit test, deployment, live auth transaction, or storage transaction was run in this audit.
- No production Vercel settings or environment variables were changed.
- No Supabase schema, auth settings, data or storage were changed.
- No dependencies were removed.
- No PR was merged.
