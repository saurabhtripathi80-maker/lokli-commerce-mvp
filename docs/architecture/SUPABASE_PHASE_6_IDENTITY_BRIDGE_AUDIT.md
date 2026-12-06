# Lokli Phase 6 — Identity Bridge Audit & Safe Cutover Design

**Project:** Lokli Dev (`bfjbotflpnpaxqdobjwv`, Mumbai)  
**Branch:** `feature/supabase-auth-foundation`  
**Status:** Runtime audit and cutover design only. No authentication code or identity data changed.

## Current verified runtime

The current application is not yet using Supabase Auth as its request identity:

- `server/_core/sdk.ts` verifies a Manus session cookie / bearer token containing the Manus `openId`.
- It calls Manus user-info endpoints to validate/synchronize the user.
- It resolves the application user through `db.getUserByOpenId()` and `db.upsertUser()`.
- The tRPC context exposes the legacy Drizzle `User` object; application identity is a numeric legacy user ID.
- `server/db.ts` currently imports `drizzle-orm/mysql2` and reads `DATABASE_URL`.
- `package.json` still includes `mysql2`; it does not yet include the Supabase JS client.
- The Supabase Auth trigger creates `public.profiles.id = auth.users.id` (UUID), but no verified bridge currently maps this UUID to a legacy Manus user.
- Existing onboarding RPCs depend on a real Supabase Auth JWT and `auth.uid()`. A Manus session is not such a JWT.

This means the app's legacy runtime/database layer has not yet been cut over to Supabase PostgreSQL. The MySQL driver in the repository is legacy code; it is not evidence that a new database named `lokli_db` exists or should be created.

## Non-negotiable identity rules

1. Supabase Auth UUID is the canonical identity for new Supabase-owned tables and RLS.
2. Preserve every existing numeric legacy user ID and Manus `openId` until all dependent records and routes have been migrated.
3. Never derive a user's UUID from a numeric ID, email, phone number, or client-supplied value.
4. Never auto-link accounts on email equality alone. Linking requires proof of control of both the existing Manus session and the new verified Supabase Auth session, or a verified provider-level identity assertion.
5. Never let the browser write identity mappings or choose the target legacy user ID.
6. Never expose Supabase service-role/secret credentials to the browser.
7. Do not switch the login flow while protected tRPC routes still expect the old numeric user object.

## Proposed bridge record (design only; not created)

After the PostgreSQL migration and identity-provider decision, use a private server-only mapping table with:

- `auth_user_id uuid` — primary key and FK to `auth.users(id)`.
- `legacy_user_id bigint` — unique, preserving the old numeric user ID.
- `legacy_provider text` — initially `manus`.
- `legacy_subject text` — unique, preserving the verified Manus `openId`.
- `link_method text`, `verified_at timestamptz`, `linked_at timestamptz`, and audit metadata.

The mapping must live outside the exposed public Data API, have no browser read/write grants, and be writable only through a server-controlled linking operation. It should be created only when both identity proofs can be verified and the legacy user row has been migrated into PostgreSQL.

## Provider decision required before implementation

Supabase Auth supports configured OAuth/OIDC providers and current documentation describes custom OIDC providers. Manus' current OAuth integration in this repository uses Manus-specific token exchange and user-info endpoints; the repository evidence does not establish that Manus exposes a compatible OIDC issuer/discovery/JWKS contract.

Therefore:

- First verify whether Manus offers a standards-compliant OIDC issuer, discovery document, authorization endpoint, token endpoint and JWKS.
- If compatible, evaluate it as a Supabase Auth custom OIDC provider in the development project.
- If not compatible, design a staged user-initiated account-link flow using a supported Supabase Auth method, requiring both the current Manus session and a newly verified Supabase identity.
- Do not build a custom JWT signing shortcut or pass Manus tokens directly to Supabase RLS.

## Safe implementation order

1. Complete the legacy identity call-site audit across routers, middleware, background jobs and data helpers.
2. Finish the MySQL-to-PostgreSQL schema and query migration before removing the old numeric identity contract.
3. Decide and test the provider/linking path with test accounts.
4. Add the private mapping table and server-only linking service.
5. Extend the server context to expose both `authUserId` and `legacyUserId` during a controlled compatibility window.
6. Convert authorization to organization/store memberships and RLS; do not trust a client role field.
7. Migrate routes and tests in batches; keep Manus login available until all protected routes pass.
8. Only then retire the legacy session and numeric identity compatibility layer.

## Current status and limits

- No login or session code was changed.
- No Supabase Auth users were created.
- No legacy user records were copied or linked.
- No identity mapping table was created.
- No MySQL-to-PostgreSQL commerce migration was performed.
- No production database or credentials were changed.

## Source references

- Supabase Identity Linking: https://supabase.com/docs/guides/auth/auth-identity-linking
- Supabase Custom OAuth/OIDC provider support must be verified against the current project configuration before enabling it.
