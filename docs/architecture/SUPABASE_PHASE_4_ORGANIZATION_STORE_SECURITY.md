# Supabase Phase 4 — Organization, Store & Membership Security

**Project:** Lokli Dev (`bfjbotflpnpaxqdobjwv`, ap-south-1)  
**Branch:** `feature/supabase-auth-foundation`  
**Status:** Applied to the development Supabase project and verified. Additive changes only.

## Scope delivered

Created four PostgreSQL tables:

- `organizations`: tenant boundary; allowed types are `retailer`, `supplier`, and `brand`.
- `organization_memberships`: user membership and organization role (`owner`, `admin`, `manager`, `staff`, `viewer`).
- `stores`: retailer operating locations, linked to an organization. No warehouse entity was introduced.
- `store_memberships`: store-scoped staff roles (`manager`, `cashier`, `stock_manager`, `viewer`).

All IDs are UUIDs. Timestamps use `timestamptz`. Foreign keys and unique constraints enforce organization/store ownership and ensure a store member must also belong to the same organization.

## Security model

- RLS is enabled on all four tables.
- Organization rows are visible only to active organization members.
- Membership visibility is limited to the member and authorized organization admins/owners.
- Store visibility is limited to organization members or members assigned to that store.
- Organization membership administration is restricted to organization owners/admins; an existing owner cannot be edited or removed through these policies.
- Store membership administration is restricted to organization owners/admins.
- Store lifecycle status is not editable by authenticated clients; it remains trusted-backend controlled until a dedicated approval workflow exists.
- No `anon` access was granted.
- Helper functions live in the non-exposed `private` schema, use a pinned empty search path, derive identity only from `auth.uid()`, and do not accept a caller-supplied user ID. Execute is revoked from `PUBLIC` and `anon`, and granted only to `authenticated`.

## Important implementation boundary

Authenticated clients cannot create organizations directly. The future trusted backend must create the organization and its first active `owner` membership atomically. This bootstrap path, invitation acceptance, and app/API integration are intentionally not implemented in this database foundation step. Do not expose a generic owner-assignment endpoint.

The existing `profiles.role` remains for compatibility and is not the authorization source for tenant access. The current Manus OAuth application login remains unchanged; Supabase Auth app cutover is not part of this phase.

## Verification

Verified against the live development database after applying migrations:

- All four tables exist and have RLS enabled.
- RLS policy counts: organizations 2; organization_memberships 4; stores 4; store_memberships 4.
- Foreign keys and uniqueness constraints exist, including composite store/organization and organization/user membership constraints.
- `anon` cannot read organizations.
- `authenticated` cannot create organizations directly.
- `authenticated` can update a store's name but cannot update its lifecycle status.
- Private helper functions are owned by `postgres`; `anon` cannot execute them and `authenticated` can.
- Supabase security, performance, and health issue checks returned no warning-or-higher findings.

## Applied Supabase migration history

- `20261205171608` — `lokli_organization_store_membership_foundation`
- `20261205171636` — `lock_store_status_to_trusted_backend`

No existing data was deleted. No MySQL database, Manus OAuth login, or production project was changed.
