# Lokli PostgreSQL Phase 3 — Canonical Identity, Tenancy & Catalogue Design

**Status:** Architecture design approved for review; SQL not applied yet.  
**Target:** Supabase project `lokli-dev` (Mumbai, PostgreSQL 17).  
**Branch:** `feature/supabase-auth-foundation`

## 1. Architecture correction: one user can act in more than one capacity

The first Supabase Auth foundation currently gives each profile one `role` value and defaults every signup to `customer`. That is safe as a signup default, but it must **not** become Lokli's complete authorization model.

A real Lokli user may:
- shop as a customer;
- own/manage one or more retail stores;
- represent a supplier organization;
- have different permissions in different stores/organizations.

Therefore:
- `auth.users.id` is the canonical UUID identity.
- `public.profiles` stores personal profile fields only (name, phone, avatar, account status).
- Organization role is assigned through organization membership.
- Store-specific access is assigned through store membership/role.
- Platform-wide administration is separate and granted only by trusted platform-admin workflows.
- A customer does not need a company membership to shop.
- Supplier is an organization type/network participant, not a single global user role.
- A profile's existing `role` column may remain temporarily for compatibility, but authorization policies must not trust it as the sole role source. Plan a later safe deprecation after code cutover.

This avoids a design flaw where a retailer-owner account cannot also shop, or where one user's role in one store accidentally grants access to another store.

## 2. Canonical entity model

### Identity
- `profiles`: 1:1 with `auth.users`; UUID primary key. Personal information and account lifecycle.
- No separate application password table. Supabase Auth owns credentials/sessions.
- Do not copy editable `raw_user_meta_data` into authorization claims.
- User-editable profile fields never include role, company, store, approval status or suspension state.

### Organizations
- `organizations`: legal/business entity with type `retailer`, `supplier`, or `brand`; status `pending`, `active`, `suspended`.
- A retailer may own multiple `stores`.
- A supplier organization may publish supplier catalogue and accept retailer purchase orders later.
- A brand can be represented as a catalogue owner/brand partner; it is not automatically a retailer or supplier.
- Avoid a hard-coded `distributor` role unless a confirmed product workflow requires it. Distribution can initially be modelled as supplier capability/metadata rather than another login type.

### Membership and access
- `organization_memberships`: user ↔ organization with roles `owner`, `admin`, `manager`, `staff`, `viewer`; membership status `invited`, `active`, `suspended`, `revoked`.
- `store_memberships`: user ↔ store with store roles `owner`, `manager`, `cashier`, `stock_manager`, `viewer`; status as above.
- A user can have multiple memberships. Store membership must be scoped to a store whose owning organization they belong to.
- Platform admin is a separate privileged grant, not a customer-editable profile field or a store role.
- Role changes and membership invitations must be performed by trusted server/admin flows and audited.

### Retail locations
- `stores`: belongs to one retailer organization; contains display name, address, locality, city, postal code, optional latitude/longitude, delivery radius, operating status and timestamps.
- Keep sensitive exact address and location fields out of public catalogue queries unless needed for fulfilment; public discovery can expose only approved fields.
- Store operational status (open/closed/suspended) is distinct from organization verification/approval.

### Catalogue
- `product_categories`: hierarchical category tree; self-reference parent.
- `products`: Lokli-owned canonical product master, with title, brand label/reference, description, images and lifecycle.
- `product_skus`: sellable unit/pack/barcode, quantity unit, pack quantity, GST rate, MRP in paise, active state.
- `retailer_assortments`: optional organization-level product selection, unique by retailer organization + SKU.
- `store_product_offers`: store-specific price, availability, offer status, optional stock visibility; unique by store + SKU.
- Product master does not require Shopify IDs. Any historical external IDs belong in a nullable integration mapping table, if later required.
- Store offer price is the customer-facing price; product SKU MRP is reference data. Do not assume a global SKU selling price is valid for every store.

## 3. Proposed ER relationship

```mermaid
erDiagram
  AUTH_USERS ||--|| PROFILES : identity
  PROFILES ||--o{ ORGANIZATION_MEMBERSHIPS : joins
  ORGANIZATIONS ||--o{ ORGANIZATION_MEMBERSHIPS : has
  ORGANIZATIONS ||--o{ STORES : owns
  PROFILES ||--o{ STORE_MEMBERSHIPS : assigned
  STORES ||--o{ STORE_MEMBERSHIPS : has
  PRODUCT_CATEGORIES ||--o{ PRODUCTS : groups
  PRODUCTS ||--o{ PRODUCT_SKUS : has
  ORGANIZATIONS ||--o{ RETAILER_ASSORTMENTS : selects
  PRODUCT_SKUS ||--o{ RETAILER_ASSORTMENTS : selected
  STORES ||--o{ STORE_PRODUCT_OFFERS : publishes
  PRODUCT_SKUS ||--o{ STORE_PRODUCT_OFFERS : offered
  ORGANIZATIONS ||--o{ SUPPLIER_CATALOG_ITEMS : supplies
  PRODUCT_SKUS ||--o{ SUPPLIER_CATALOG_ITEMS : supplied
```

## 4. Draft PostgreSQL schema contract (not yet applied)

Use UUID primary keys for new core entities. Use `timestamptz` and UTC storage. Prefer snake_case table/column names in PostgreSQL. Use `numeric` for rates/weights where fractional values are required; use integer paise for money.

### organizations
- `id uuid primary key default gen_random_uuid()`
- `name text not null`
- `organization_type text check in ('retailer','supplier','brand')`
- `status text check in ('pending','active','suspended') default 'pending'`
- `gstin text null`, `phone text null`, `city text null`
- `created_at timestamptz not null default now()`, `updated_at timestamptz not null default now()`
- GSTIN validation/uniqueness should be conditional and jurisdiction-aware; do not force it for unregistered/small retailers.

### organization_memberships
- `id uuid primary key`
- `organization_id uuid not null references organizations(id)`
- `user_id uuid not null references profiles(id)`
- `role text check in ('owner','admin','manager','staff','viewer')`
- `status text check in ('invited','active','suspended','revoked')`
- `created_at`, `updated_at`
- unique active membership strategy must allow history; use partial unique indexes or a separate invitation lifecycle rather than a simplistic unique constraint that prevents rejoining.

### stores
- `id uuid primary key`
- `organization_id uuid not null references organizations(id)`
- `name text not null`, `address_line text`, `locality text`, `city text not null`, `state_code text`, `postal_code text`
- `latitude numeric(9,6)`, `longitude numeric(9,6)`, `delivery_radius_km numeric(6,2)`
- `status text check in ('active','closed','suspended') default 'active'`
- `created_at`, `updated_at`
- Add coordinate range and non-negative radius checks. Add geospatial extension/index only when location discovery implementation is ready and cost/need are verified.

### store_memberships
- `id uuid primary key`
- `store_id uuid not null references stores(id)`
- `user_id uuid not null references profiles(id)`
- `role text check in ('owner','manager','cashier','stock_manager','viewer')`
- `status text check in ('invited','active','suspended','revoked')`
- `created_at`, `updated_at`
- Ensure organization membership relationship is validated; use a composite FK or trusted membership RPC/trigger design after the exact multi-store organization model is finalized.

### product_categories
- `id uuid primary key`, `parent_id uuid references product_categories(id)`
- `name text not null`, `slug text not null unique`, `image_path text`, `is_active boolean not null default true`, `created_at`
- Prevent category cycles in trusted write paths; a simple self-FK alone does not prevent cycles.

### products
- `id uuid primary key`, `category_id uuid references product_categories(id)`
- `title text not null`, `brand_name text`, `description text`, `image_path text`
- `status text check in ('draft','active','archived') default 'draft'`
- `created_at`, `updated_at`
- Brand entity relation can be introduced separately if brand onboarding becomes a real workflow.

### product_skus
- `id uuid primary key`, `product_id uuid not null references products(id)`
- `sku_code text not null unique`, `barcode text`, `pack_size_label text`
- `quantity_unit text` (e.g. piece, kg, litre), `pack_quantity numeric(12,3)`
- `mrp_paise bigint not null default 0`, `gst_rate numeric(5,2) not null default 0`
- `status text check in ('draft','active','out_of_stock','discontinued') default 'draft'`
- Checks: MRP >= 0, GST rate within permitted range, pack quantity > 0 when supplied. Barcode uniqueness should be partial/conditional because null and duplicate packaging barcodes need deliberate policy.

### retailer_assortments
- `id uuid primary key`, `retailer_organization_id uuid not null references organizations(id)`
- `sku_id uuid not null references product_skus(id)`
- `status text check in ('selected','active','removed') default 'selected'`
- `created_at`, `updated_at`
- unique (`retailer_organization_id`, `sku_id`).

### store_product_offers
- `id uuid primary key`, `store_id uuid not null references stores(id)`
- `sku_id uuid not null references product_skus(id)`
- `selling_price_paise bigint not null`, `status text check in ('draft','published','paused') default 'draft'`
- `available_for_sale boolean not null default true`, `created_at`, `updated_at`
- unique (`store_id`, `sku_id`); selling price >= 0.
- The store's price is private to that store's authorized staff and visible to customers through public/approved marketplace projections only.

## 5. Critical RLS and authorization model

RLS must be written per table and role. Do not create broad policies that say only `TO authenticated`.

- Profiles: user can select/update only own safe fields; cannot change account status or platform privileges.
- Organizations: public/unauthenticated users see no private organization records. Active members can read their organization; only owner/admin can edit settings.
- Organization memberships: member can read relevant membership rows; only authorized organization owner/admin can invite, change or revoke members.
- Stores: approved marketplace projection can expose approved public fields for active stores; full store data visible to active store members and organization admins.
- Store memberships: a user sees own membership and authorized store managers see membership records for their store.
- Product catalogue: active public products/SKUs may be discoverable; only trusted catalogue admins can create/modify canonical products.
- Retailer assortments: only the owning retailer organization can manage its assortment.
- Store offers: only store members with appropriate role can write; customer reads only published offers from active stores.
- Service role must remain server-only. Never put service-role/secret keys in frontend environment variables.
- All policies must call indexed helper predicates carefully; avoid recursive RLS by using a well-reviewed private helper schema/function design. Prefer invoker-safe patterns; if SECURITY DEFINER is genuinely required, put it in a non-exposed schema, pin search_path, check auth.uid() explicitly, revoke default PUBLIC execute and audit it.

## 6. Migration and compatibility approach

1. Keep current `profiles` and auth trigger intact for now; do not change signup flow in this design-only step.
2. Create new UUID-based core tables alongside the legacy MySQL schema (which currently exists only in source code; Supabase public schema contains profiles only).
3. Add explicit legacy mapping only if data import or compatibility requires it. Do not assume existing numeric IDs map to UUIDs.
4. Convert backend reads/writes behind service functions and test each domain.
5. Only after all runtime call sites and RLS tests are ready, switch authentication and retire Manus identity.
6. Shopify external IDs are not part of the new product identity. Keep a separate integration mapping only if a real importer/exporter needs it.
7. Do not create warehouse tables/module in this phase.

## 7. Design issues deliberately left open

These require evidence or a product decision before final SQL:
- Can a single retailer organization own multiple stores? Proposed yes.
- Can a supplier organization also operate retail stores? Proposed yes via separate organization types/memberships, but not automatically.
- Is brand onboarding a real first-pilot workflow or just a product label? Proposed brand label first; brand organization later.
- Customer addresses and delivery instructions need a separate privacy-scoped customer address table before checkout/order migration.
- Store geospatial search: start with city/locality/postal code; add PostGIS only when radius discovery requires it.
- SKU weighted goods: quantity unit and fractional pack quantity are included; checkout line precision/rounding must be designed with cart/order schema.
- Group buying requires its own campaign/participant/threshold/settlement domain; it is not solved by a generic offer row.
- GSTIN and phone uniqueness should be based on verified onboarding rules, not assumed globally.

## 8. Next gate

Before applying DDL, validate this contract against:
1. all existing migration definitions and write paths;
2. profile schema and current grants/policies;
3. multi-store cart/order schema and customer/store ownership model;
4. RLS negative tests (customer A cannot read customer B; store A cannot read store B; supplier cannot read retailer-private data);
5. backend identity adapter design.

**No DDL has been applied in this phase.** This is intentional: the current app is still MySQL-backed and an unreviewed schema cutover would create a split-brain system.
