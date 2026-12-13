# Lokli canonical identity bridge — implementation decision

Status: design gate; no production or live-database changes.

## Current verified architecture

- Supabase Auth UUID is the identity used by the Supabase schema.
- `public.profiles.id` is a 1:1 foreign key to `auth.users.id`; profile role is not the organization authorization source.
- `public.organization_memberships` and `public.store_memberships` use Supabase Auth UUIDs and are the authorization source for organization/store access.
- The legacy application still authenticates a separate MySQL/Manus `users.id` (integer) and uses legacy `platformProfiles`, `workspaceMemberships`, `companies`, and `stores`.
- The current tRPC context verifies these identities independently. A Supabase UUID is never converted into a legacy integer user.
- The current legacy profile shape is one profile per legacy user and includes a single `companyId` / `storeId`; it does not represent owner-many-stores or many-owners-per-store.

## Non-negotiable security rules

1. Never link accounts by matching email address, phone number, display name, or user-editable metadata.
2. Never copy a legacy admin/retailer/supplier role into Supabase profile metadata or trust JWT user metadata for authorization.
3. Supabase organization/store membership rows remain the authorization source for Supabase commerce routes.
4. A link must be explicit and auditable: both identities must be authenticated and the association must be verified through a trusted, one-time linking flow or a documented operator-assisted process.
5. A legacy identity link must be unique in both directions; reject ambiguous, reused, or conflicting mappings.
6. No service-role key in the browser. Any privileged linking operation must be server-side, narrowly scoped, rate-limited, and audited.
7. Keep the legacy login path working until each dependent router and data ownership path has been migrated and acceptance-tested.

## Proposed implementation sequence

### Phase A — inventory and reconciliation
- Inventory all legacy users, platform profiles, organization/company/store records, memberships, and customer links.
- Produce counts and duplicate/conflict reports without exporting personal data.
- Map legacy company/store IDs to existing Supabase organization/store UUIDs only where a verified business mapping exists.
- Do not auto-create or auto-link records from email matches.

### Phase B — explicit identity-link registry
- Add a private mapping table with a unique Supabase Auth UUID and unique legacy user ID, created timestamp, verification method, verifier/audit reference, and revocation metadata.
- Revoke direct client access; expose only narrow server-side lookup/link operations.
- Require proof of control of both identities (or operator-reviewed verification) before inserting a mapping.
- Add tests for duplicate links, conflicting links, unverified requests, revoked links, and replay attempts.

### Phase C — canonical server resolver
- Resolve the verified Supabase UUID to a legacy user ID only through the registry.
- Fail closed when the link is absent, revoked, ambiguous, or inconsistent.
- Do not silently fall back to email/phone matching.
- Keep role checks separate: legacy admin authority stays on the legacy admin path until formally migrated; Supabase organization/store permissions come from active membership rows.

### Phase D — multi-store authorization
- Replace one-profile/one-store assumptions with membership-driven access.
- Resolve active organization memberships and all active store memberships on each protected operation.
- Validate the requested store against the caller's membership and the store's organization.
- Add cross-store and cross-organization denial tests for every store-scoped read/write path.

### Phase E — gradual router migration
- Migrate one router/workflow at a time to Supabase identity and caller-scoped RLS.
- Add dual-path regression tests before removing any legacy auth dependency.
- Remove legacy auth only after all three workspaces (Customer, Retailer, Supplier) pass end-to-end tests.

## Required acceptance tests before production

- Supabase-only session cannot access legacy protected routes without an explicit verified link.
- Legacy-only session cannot access Supabase protected routes.
- Linked session resolves exactly one legacy identity.
- Email collision does not link two accounts.
- A user cannot link another person's legacy account.
- A user with multiple stores can access only their active memberships.
- Store A cannot read or mutate Store B data, including via guessed UUIDs or RPC arguments.
- Supplier organization cannot access retailer-only resources unless an explicit relationship and policy allow it.
- Revocation blocks subsequent requests.
- Existing legacy sessions continue working during phased migration.

## Release gate

This document is not an implementation or a claim that authentication is production-ready. The identity bridge remains blocked until the legacy identity inventory and explicit verification/linking method are agreed, implemented on a feature branch, and covered by tests. No live migration, PR merge, or production deployment is authorized by this document.


## Implementation contract from the live schema and legacy type audit (2026-12-13)

The following details were checked against the current branch's Drizzle schema and read-only `lokli-dev` catalog inspection:

- Legacy `users.id` is a MySQL signed `INT AUTO_INCREMENT` primary key. The bridge's legacy identifier must therefore be a positive integer-compatible value (do not invent a UUID or store email as the key).
- The Supabase identity is `auth.users.id` (UUID), with `public.profiles.id` already keyed to that identity.
- Existing Supabase authorization is membership-based: `organization_memberships` has a unique organization/user pair; `store_memberships` has a unique store/user pair and composite scope relationships tying store, organization and user membership together. This supports multiple organizations/stores per Supabase user without putting a single store ID on the profile.
- The legacy `platformProfiles` table is unique on `userId` and carries one `companyId` and one `storeId`; it must not be used as the future multi-store authorization model.

### Proposed registry schema (design only; not yet migrated)

Use a non-API-exposed schema such as `private` and a table such as `private.legacy_identity_links` with:

- `supabase_user_id uuid primary key references auth.users(id) on delete restrict`
- `legacy_user_id integer not null unique check (legacy_user_id > 0)`
- `link_status text not null check (link_status in ('active','revoked'))`
- `verification_method text not null check (verification_method in ('dual_session','operator_verified'))`
- `verification_reference text not null` (opaque audit/ticket reference; never an OTP, token, password, or personal document)
- `linked_at timestamptz not null default now()`
- `linked_by uuid null references auth.users(id)`
- `revoked_at timestamptz null`
- `revoked_by uuid null references auth.users(id)`
- `created_at timestamptz not null default now()`
- `updated_at timestamptz not null default now()`

The primary key and unique legacy ID enforce one-to-one mapping. Re-linking after revocation must not silently overwrite the old row; it requires a separate reviewed lifecycle design so the audit trail remains intact. The registry must have RLS enabled, no client-facing policies, and no direct grants to `anon` or `authenticated`. Do not add it to exposed PostgREST schemas. A narrowly scoped server-only operation should perform verified linking and emit an audit event; ordinary request resolution should be read-only and fail closed for missing/revoked links.

### Required implementation tests

- Registry uniqueness: same Supabase UUID twice, same legacy integer twice, and concurrent duplicate insert.
- Invalid legacy IDs (zero, negative, overflow) rejected.
- Only dual-authenticated proof or an approved operator workflow can create a link.
- No linking by email, phone, name, or JWT user metadata.
- Revoked link cannot resolve; repeated revoke is idempotent.
- A link cannot be silently replaced or reactivated by a client request.
- Legacy-only and Supabase-only sessions remain independent until a verified registry row exists.
- Supabase organization/store membership checks remain authoritative after resolving the legacy identity.
- Cross-organization/store access remains denied for guessed IDs.

### Migration generation gate

No migration was created in this step. The connected GitHub file API can commit text but cannot run `supabase migration new`, validate CLI-generated metadata, or replay the migration against the repository's local Supabase stack. The available connected Supabase actions can apply SQL to the live project, which is explicitly not the intended next step. Therefore, do not create a hand-named migration or apply this design to `lokli-dev` through the live SQL action. The implementation remains blocked until the repository is available in a CLI-capable local/Work environment and the migration can be generated, replayed from an empty database, and tested on a branch.
