# Lokli Phase 5B — Multiple Owners, Sub-Owners & Store-Level Access

**Project:** Lokli Dev (`bfjbotflpnpaxqdobjwv`, Mumbai)  
**Branch:** `feature/supabase-auth-foundation`  
**Status:** Applied to development Supabase project and statically verified. No app UI/API integration yet.

## Business ownership model

Lokli separates the retailer business (organization) from its individual stores.

- One organization can have multiple active `owner` memberships (co-owners).
- One owner can be a member of multiple organizations and can access every store under each organization they own.
- One organization can have multiple stores.
- A store can have multiple store-scoped `owner` memberships (store co-owners).
- `admin` is the delegated sub-owner/business-admin role. It grants operational administration but does not mean legal ownership.
- Store-level `admin` is a store-scoped sub-owner; it cannot grant itself owner privileges.
- Store managers, cashiers, stock managers and viewers remain store-scoped operational roles.
- A user must first be an active member of the organization before being assigned to one of its stores. The composite foreign key enforces this.

## Database changes applied

1. Removed `organization_memberships_one_owner_per_org`; multiple organization owners are now allowed.
2. Updated organization membership insertion rules:
   - Initial creator becomes the first owner.
   - Existing organization owners may invite additional owners.
   - Organization owners/admins may invite non-owner members.
   - Only the invited account can accept an invitation.
3. Updated organization invitation acceptance so a properly invited co-owner can accept.
4. Added `owner` and `admin` to store membership roles.
5. Added store-scoped access policies:
   - Organization owners/admins have organization-wide access.
   - Store owners/admins/managers receive access only to their assigned store(s).
   - Only an organization owner or store owner may assign store-level owner/admin roles.
   - Store admins can assign operational roles, not owner/admin roles.
6. Added `accept_lokli_store_invitation(uuid)` as a SECURITY INVOKER RPC.
7. Added a store membership trigger to block users from changing their own role.
8. Added supporting indexes for foreign-key lookup paths.
9. Granted only the required organization-membership update columns (role/status/timestamp); RLS still controls which rows can be changed, and identity columns remain non-updatable.

## Guardrails and limitations

- The organization membership unique key still prevents duplicate membership rows for the same user and organization; it does not limit how many different owners the organization can have.
- The store membership unique key prevents duplicate rows for the same user and store.
- Existing owner rows cannot be removed or demoted through the current ordinary membership policies. A dedicated ownership transfer/removal workflow must be added with a last-owner safeguard before this is exposed in the app.
- Invitation UI, notification delivery and onboarding API wiring are not implemented yet.
- Existing Manus OAuth remains unchanged. These RPCs require a real Supabase Auth session.
- No test organizations, users, stores or memberships were inserted.

## Verification

- The former single-owner index is absent.
- Store role constraint includes `owner`, `admin`, `manager`, `cashier`, `stock_manager`, `viewer`.
- Both organization and store invitation acceptance RPCs are SECURITY INVOKER.
- Authenticated users can update only the approved organization membership columns; they cannot update the membership user_id.
- Authenticated can execute both invitation acceptance RPCs; anon cannot.
- Organization membership policies: 4; store membership policies: 4.
- Row counts remain zero for organizations, organization memberships, stores and store memberships.
- Supabase Security advisor: no findings.
- Supabase Health advisor: no findings.
- Performance advisor: no unindexed foreign-key finding remains. It reports informational unused-index notices because the development tables are empty and the new indexes have not yet been exercised.

## Next engineering phase

Proceed with the identity bridge only after auditing every use of legacy numeric user IDs and Manus `openId`. Preserve legacy IDs and existing Manus login until a verified account-linking route is ready. Never map users by email alone, accept client-supplied identity IDs, or fabricate UUIDs.
