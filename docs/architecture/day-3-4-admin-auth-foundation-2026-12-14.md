# Lokli Day 3–4 — Admin authorization foundation checkpoint

Date: 2026-12-14  
Branch: `feature/supabase-unified-auth-no-manus-2026-12-14`  
Status: **security audit and design checkpoint completed; runtime cutover intentionally blocked**  
Scope: branch-only documentation and read-only Supabase inspection. No live DDL, data writes, role changes, merges, or deployments.

## Executive decision

Do not switch Admin authentication to Supabase yet. Keep the existing legacy Admin gate and Manus OAuth path intact until the existing Admin authority is independently verified and the Supabase grant registry is implemented, migrated, and tested.

The live project contains a private helper, `private.is_platform_admin()`, but it is not the planned independent grant registry. Its current definition returns true only when the caller's `auth.uid()` has an active `public.profiles` row whose role is `admin`. The previously verified live profile inventory contained one customer profile and zero Admin profiles. There is no verified legacy MySQL integer ID ↔ Supabase UUID link.

A profile-role helper cannot by itself safely transfer the existing legacy Admin authority. No Admin grant was created and no user was promoted.

## Day 3 — Admin authority and data-boundary audit

### Verified live database facts

- The `private` schema exists.
- Its only base table is currently `private.lokli_document_counters`; there is no `platform_admin_grants` table and no verified legacy identity-link table.
- The existing `private.is_platform_admin()` function is `SECURITY DEFINER`, uses an empty `search_path`, and checks:
  - `auth.uid()` is not null;
  - a matching `public.profiles.id` exists;
  - `profiles.role = 'admin'`;
  - `profiles.account_status = 'active'`.
- The helper does not record grant provenance, who verified the existing Admin, revocation history, or a legacy identity link.
- The live `private.lokli_document_counters` table has RLS disabled. Supabase's table inspection marks this as a critical RLS advisory. A separate ACL inspection showed that the table's only explicit table privileges belong to `postgres`; no `anon`, `authenticated`, or `service_role` table grants were present at inspection time. This is not evidence that those API roles can currently read or write the table, but the RLS-disabled state must still be remediated through a reviewed migration with the correct internal access model.
- Schema ACL inspection showed `anon` has no `USAGE` on `private`; `authenticated` has `USAGE` but no `CREATE`; `service_role` had no `USAGE`. The existing counter table has no explicit API-role table privileges.
- The live PostgREST exposed-schema configuration was not established by the SQL inspection. Do not infer that every object in `private` is or is not reachable through every API surface from schema naming alone.

### Admin authorization decision

Use a dedicated, private, server-controlled grant record keyed by Supabase Auth UUID. It must contain at minimum:

- subject Supabase UUID;
- active/revoked status;
- grant source and verification method;
- verifier/operator identity;
- opaque audit reference;
- created, revoked, and updated timestamps;
- revocation reason/reference.

If a legacy identity link is needed during transition, keep it separate and enforce unique one-to-one constraints in both directions. Never match by email, phone, display name, or user-editable metadata.

The grant must only be created after independent proof that the linked legacy MySQL user currently has `role = 'admin'`. No grant is seeded from the current profile table. The resolver must read current grant state on each protected Admin request and fail closed. JWT claims alone are not sufficient for immediate revocation.

The existing legacy Admin route and API guards remain unchanged until the replacement has passed staging acceptance tests.

## Day 4 — guard, migration, and test readiness

### Implementation boundary

The connected GitHub workflow can edit repository files and trigger CI, but it cannot run `supabase migration new` locally or replay a newly generated migration before commit. The Supabase skill requires migration files to be generated through the CLI; do not invent a timestamped migration filename or use a live `apply_migration` call as a shortcut.

Therefore, no database migration or new Admin runtime guard was committed in this checkpoint. Adding a TypeScript guard that points to a table that does not exist would create dead or permanently failing code, not a secure implementation.

### Required implementation sequence

1. Provide a local/CI migration-generation environment that runs the supported Supabase CLI command `supabase migration new <descriptive-name>`.
2. Generate and review the private grant/identity-link migration. Explicitly revoke default API-role privileges; grant only the exact server-side read/write access required. Keep the grant tables out of exposed API schemas and prevent browser writes.
3. Add a narrowly scoped server-side resolver. It must verify the Supabase user, query the current grant state, reject missing/duplicate/conflicting/revoked records, and fail closed on database errors.
4. Keep grant issuance separate from ordinary Admin request handling. Require independently verified legacy Admin authority and an auditable operator-controlled process before the first grant.
5. Add regression tests for no session, non-admin session, forged `user_metadata`, profile-role-only user, missing grant, active grant, revoked grant, database outage, duplicate legacy link, conflicting UUID link, replay, and unauthorized grant mutation.
6. Add Admin route-gate tests and verify the old legacy Admin path still works during the transition.
7. Replay all migrations in an isolated local Supabase instance; run database security tests, type-check, unit tests, and production build. Only then open a draft PR for review.

### Additional live Supabase security findings

The current Supabase security checks also report:

- 83 functions callable by `authenticated` that are flagged as `SECURITY DEFINER` advisories;
- 4 anonymous-callable functions flagged by the security check;
- leaked-password protection is disabled.

These are review findings, not proof that every flagged function is exploitable. Many Lokli functions are intentional business operations and may contain their own membership/ownership checks. Do not blanket-revoke execution. Review each function's body, caller checks, object ownership, search path, and required client workflow; then write focused regression tests and remediate by function group.

The RLS-disabled counter table warning must also be handled separately. Do not enable RLS without first documenting the intended internal access path and policies, because doing so without matching policies can break document-number generation.

## Day 3–4 exit status

| Target | Status |
|---|---|
| Inspect current Admin helper and live role source | Complete |
| Verify whether a dedicated grant table exists | Complete — it does not |
| Verify current private-schema/table ACLs | Complete |
| Define safe grant and identity-link model | Complete |
| Preserve legacy Admin path | Required; no cutover performed |
| Generate and replay grant migration | Blocked — CLI migration-generation environment unavailable |
| Implement and integrate Supabase Admin guard | Blocked — grant table and verified Admin UUID do not exist |
| Verify existing Admin identity and create grant | Blocked — no verified identity link; no grant authorized |
| End-to-end Admin acceptance tests | Pending — verified test identity required |

## Explicitly unchanged

- No live Supabase schema or data changed.
- No Admin role or grant was assigned.
- No legacy-to-Supabase identity link was created.
- No Manus OAuth route, cookie, environment variable, or login flow was removed.
- No GitHub branch was merged.
- No Vercel deployment or production setting was changed.

## Next safe checkpoint

The next implementation checkpoint begins with setting up a supported local Supabase CLI migration workflow and independently verifying the existing legacy Admin identity. Until those prerequisites exist, the correct behavior is to keep Admin on the current legacy gate and not pretend that the Supabase cutover is complete.


## Follow-on retailer workspace UI checkpoint — 2026-12-14

The attached mobile screenshots showed that a verified retailer owner was landing on the permitted-module directory rather than a dashboard, and the module descriptions were repetitive. The repository review identified the reason: the live Supabase retailer dashboard was rendered only when the linked store status equalled `active`; otherwise the fallback directory was rendered even when the user had a valid retailer membership.

A branch-only UI change now:
- adds a responsive retailer navigation shell with a persistent desktop left sidebar and a mobile navigation drawer;
- places the store identity and active section in the workspace header;
- routes permitted role-specific modules through the existing retailer URLs;
- allows a verified retailer membership to open the Supabase dashboard even while store activation is still pending, so the user is not sent back to the module directory;
- adds an `+ Add stock` shortcut on the Inventory route that scrolls to the existing stock-movement / inward form. It does not create a second inventory write path.

The supplier relationship component currently has no direct “create supplier” operation. Its records are populated after an eligible supplier publishes a deal or a purchase order creates the relationship. Therefore a generic “+ Add supplier” control was not added: it would imply a create operation that the backend does not support. A proper supplier discovery / connection workflow must be designed against the supplier organisation and membership model before exposing that action.

The existing Admin Portal remains a separate `/admin` workspace with its own AdminHub sections and homepage entry. However, its route gate and platform APIs still rely on the legacy Admin session. This UI work does not remove Manus OAuth or switch Admin authentication. A Supabase-only Admin login remains blocked until the existing Admin identity is independently verified and a private, auditable grant registry is implemented and tested.

### Verification boundary
- Repository changes are on the existing feature branch only.
- Latest commit CI run: pending at the time of this update; no successful result claimed.
- No live database changes, role grants, merge, or deployment.


## Follow-on route consistency correction — 2026-12-14

A further route audit found that the direct Retailer Products, Offers, Supplier Bulk Deals, and Settings routes bypassed the shared retailer shell even though the primary RetailerHub routes used it. These routes now render inside a shared Supabase-authenticated route frame with the same responsive sidebar and store identity header.

The retailer membership selector now accepts an active store membership whose store lifecycle status is `pending`, in addition to `draft` and `active`. This preserves the verified membership boundary while allowing a retailer owner to reach the dashboard during store activation review. Marketplace publication remains controlled separately by store lifecycle status and existing RLS checks.

CI run #2448 passed on the prior checkpoint, including type-check, tests, build, empty-database migration replay, and database security regression tests. The latest route consistency commits have a new CI run #2453 queued; do not treat that new commit as verified until both jobs complete successfully.

The remaining Admin cutover is still blocked by the absent private grant table and missing verified Supabase identity link for the existing Admin. No Manus removal or Supabase Admin privilege grant is authorized by this UI checkpoint.


## Final Day 3–4 verification checkpoint — 2026-12-14

CI run #2458 on commit `35d116e632d7555c829ae49b34d27de215a9f9ce` completed successfully:
- Type-check, automated tests, and application build passed.
- Isolated Supabase startup and replay of all repository migrations from an empty database passed.
- Database security regression tests passed.

The Supabase live-project inspection was read-only. It returned one profile and that profile's role is `customer`; no Admin profile was present. A targeted catalog query found no matching Admin grant, identity-link, or Admin-audit table in the inspected `public` and `private` schemas. This confirms that a live Supabase Admin grant registry is not currently available to support a safe Supabase-only Admin cutover.

The Admin UI remains a separate `/admin` route and the existing Admin API guard remains the legacy `adminProcedure`. It is not accurate to claim that Admin authentication is already independent of Manus. No Admin privilege was granted, no live schema was changed, and no legacy OAuth dependency was removed.

Day 3–4 verification outcome:
- Retailer route/navigation changes: CI-verified on the tested commit.
- Admin separation in the application route structure: present.
- Supabase Admin grant registry and verified legacy-to-Supabase Admin identity link: not implemented.
- Supabase-only Admin login and Manus removal: not complete.
- Live deployment and real-user end-to-end validation: not performed.

The remaining Admin identity/grant foundation requires a CLI-generated, reviewed migration, local replay, server-only audited grant operations, and explicit verification of the current Admin identity. The GitHub-only file workflow used for this checkpoint cannot run `supabase migration new` or perform local migration development; do not invent a migration timestamp or apply live DDL as a substitute.
