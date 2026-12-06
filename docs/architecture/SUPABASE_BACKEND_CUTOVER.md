# Supabase backend and Auth cutover

## Target architecture

Supabase PostgreSQL is Lokli's single source of truth for application data. Supabase Auth is the identity provider. GitHub stores application source code; Manus remains the development/preview runtime.

## Current verified state

- Supabase project: `lokli-dev` (Mumbai region).
- `public.profiles` is linked 1:1 to `auth.users` by UUID.
- Profile roles: customer, retailer, supplier, delivery_person, admin.
- New Auth users receive a profile automatically and always start as `customer`.
- Users can read and update only their own profile. Authenticated users can update only full_name, phone, avatar_path, and updated_at; role and account_status are not user-editable.
- Profile RLS is enabled.
- The repository's current application backend is not yet cut over: it still uses Manus OAuth sessions, MySQL Drizzle schema, and mysql2. Do not enable the new Auth login in the app until the PostgreSQL backend conversion is ready.

## Required cutover sequence

1. Inventory every MySQL/Drizzle table, relation, index, enum, trigger, procedure, view, and SQL query used by the application.
2. Design and review equivalent PostgreSQL migrations. Preserve business semantics, ownership boundaries, money-in-minor-units, and store-level isolation.
3. Create PostgreSQL versions of all required application tables in Supabase. Keep the current Auth/profile foundation intact.
4. Convert the server data-access layer from `drizzle-orm/mysql2` to a PostgreSQL-compatible driver/schema and update MySQL-specific SQL syntax.
5. Introduce Supabase Auth JWT verification in the server. Map `auth.users.id` UUIDs to application profile and organization/store memberships; never trust a role supplied by the browser.
6. Apply RLS to every exposed table. Customer, retailer, supplier, rider, and admin access must be scoped by authenticated identity and authorized memberships.
7. Migrate any required existing data only after a verified export, mapping plan, backup, and reconciliation.
8. Add automated tests for cross-customer, cross-store, cross-supplier, and privilege-escalation attempts.
9. Only after these checks pass, switch the app login from Manus OAuth to Supabase Auth and remove the old auth flow in a separate reviewed change.

## Safety rules

- Do not point the current MySQL/Drizzle backend at a Supabase PostgreSQL connection string; the drivers and schema dialects are incompatible.
- Do not run `drizzle-kit push` or `db:push` during this cutover.
- Do not delete or rename legacy tables during the initial migration.
- Do not allow public signup metadata to assign retailer, supplier, delivery, or admin roles. Those roles require a trusted onboarding/approval workflow.
- Keep payment, wallet, loyalty, and Khata ledgers separate.
- Do not enable the new app login until the server data layer and authorization checks are ready.
