# Lokli Phase 7C — Supabase Auth Integration Architecture

**Status:** Architecture verified; implementation not yet started  
**Environment:** `lokli-dev` (Supabase Free, Mumbai)  
**Repository branch:** `feature/supabase-auth-foundation`

## 1. Decision

Supabase Auth is the canonical identity provider for Lokli. The immutable application identity is `auth.users.id` (UUID). `public.profiles.id` remains a 1:1 profile reference to that UUID.

Manus Personal login remains temporarily available only for the existing application runtime during the migration. It is not a source of Supabase identity, and no automatic identity linking will be performed.

## 2. Verified current state

- The React client is a Vite SPA. `client/src/main.tsx` creates the tRPC client and currently forwards the legacy Manus session cookie / preview Bearer fallback.
- `client/src/const.ts` starts the Manus OAuth portal flow.
- `server/_core/sdk.ts` validates an app-signed HS256 session containing Manus `openId`, then loads a legacy numeric MySQL user through `db.getUserByOpenId()`.
- `server/_core/context.ts` exposes only the legacy `User | null` as `ctx.user`.
- `server/_core/trpc.ts` protects procedures using that legacy user and checks admin using the legacy `user.role`.
- `server/db.ts` and `drizzle/schema.ts` remain MySQL-based. This phase must not redirect them to Supabase or run `db:push`.
- The application does not yet depend on `@supabase/supabase-js`.
- Supabase already has the auth trigger that creates a profile from `auth.users`; it assigns every new account the safe baseline role `customer`. User metadata is used only for display name, never authorization.
- Organization, organization-membership, store, store-membership and catalogue tables exist in `lokli-dev`, with RLS enabled. There are currently no business fixture rows.
- Latest Supabase issue checks returned no findings; security, performance and health checks completed.

## 3. Target request identity model

For the transition, keep two identities explicitly separate in the server context:

- `legacyUser`: existing Manus/MySQL numeric user, used only by legacy routes until each route is migrated.
- `authUser`: verified Supabase Auth user with UUID, used by new Supabase-backed routes.

Do not overload `ctx.user` with two incompatible types. Do not translate a Manus `openId` into a Supabase UUID by guesswork, email equality, user metadata, or a client-supplied ID.

New Supabase-backed tRPC procedures should validate the incoming Supabase access token on the server with Supabase Auth `getUser(token)` (network-verified identity), then create a request-scoped Supabase client carrying that same user's JWT. Database access from those routes must run under the caller's JWT so PostgreSQL RLS remains effective.

## 4. Client and key handling

- Browser client: `@supabase/supabase-js` with project URL and **publishable key** only.
- Never put a Supabase secret/service-role key in Vite variables, browser bundles, source control, or client storage.
- Browser auth session is managed by the Supabase client. tRPC sends the current access token as an Authorization Bearer header for new Supabase-backed routes.
- Server validates tokens with `auth.getUser(token)`; never authorize by merely decoding a JWT or trusting a client-supplied UUID.
- Do not add `@supabase/ssr` solely for this Vite SPA unless a concrete server-rendering/cookie requirement is established.

## 5. Authentication method rollout

Recommended first implementation: native Supabase Auth with email sign-up/sign-in for controlled development testing. Phone OTP is a product requirement candidate for Indian retailer/customer onboarding, but it depends on an SMS provider, delivery reliability, rate limits and possible usage charges. Do not enable or promise phone OTP until provider, cost and abuse controls are reviewed.

No social provider or Manus custom OAuth provider is required for the first POC.

## 6. Authorization model

- Authentication answers “who is signed in?”; it does not grant retailer access.
- Customer accounts can exist without organization membership.
- Retailer access is derived from active organization and store memberships.
- Multiple organization owners and multiple stores per owner remain supported.
- Store switching must list only stores the verified UUID is authorized to access.
- Platform admin must use a separate trusted server-controlled grant; never rely on signup metadata or a self-editable profile role.
- RLS remains the final data boundary. Hiding UI routes is not authorization.

## 7. Safe rollout sequence

1. Add a Supabase browser client and auth screens behind a development-only feature flag; do not replace Manus login.
2. Add a server-side Supabase token verifier and separate `authUser` context, leaving legacy `ctx.user` intact.
3. Add a small, non-sensitive identity/profile read endpoint and verify RLS with a real test account.
4. Add organization/store membership discovery and store switching using UUID membership tables.
5. Migrate one low-risk Supabase-backed feature end-to-end and test cross-store denial.
6. Migrate business routes in controlled groups; only then plan legacy Manus session retirement.

Rollback at every stage: disable the new auth feature flag; existing Manus login and legacy MySQL runtime remain untouched.

## 8. Required acceptance tests before making Supabase Auth the default

- New signup creates exactly one profile with matching UUID.
- Client cannot set or elevate profile role/account status.
- Invalid, expired, missing and tampered tokens are rejected by protected Supabase routes.
- User A cannot read User B's profile or memberships.
- A customer without retailer membership cannot access retailer operations.
- An owner with multiple stores can see only stores in their authorized organization.
- A store-only manager cannot access another store in the same or another organization unless explicitly assigned.
- Store switching changes the active scope but does not grant new permissions.
- Legacy Manus login and existing routes still work during staged migration.
- No secret/service-role key appears in client build output.

## 9. Not changed in Phase 7C architecture work

No package was installed, no environment variable was changed, no Auth provider setting was changed, no user was created, no identity was linked, no database migration was applied, and no Manus login or MySQL runtime code was changed.

## 10. Current implementation blockers

- Supabase Auth email/phone provider settings and redirect allow-list have not yet been verified in the dashboard.
- A controlled test account and test redirect origin must be selected before the first end-to-end auth test.
- Phone OTP provider and cost are undecided.
- Legacy user identity mapping is intentionally deferred until a verified, user-approved account-linking process is designed.
