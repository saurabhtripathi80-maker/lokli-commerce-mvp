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
