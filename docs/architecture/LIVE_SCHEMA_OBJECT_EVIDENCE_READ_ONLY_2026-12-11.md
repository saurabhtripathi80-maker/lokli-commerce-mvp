# Live Supabase Schema Object Evidence — Read-only Snapshot

**Snapshot date:** 2026-12-11  
**Project:** `lokli-dev` / `bfjbotflpnpaxqdobjwv`  
**Purpose:** Add live catalog evidence to migration-lineage reconciliation.

## Safety and scope

All evidence below was collected with read-only catalog queries. No schema, data, grants, RLS policies, migration history, or application code was changed. This is a selected-object snapshot, not a full schema dump and not proof that any particular migration file was executed.

## Selected live tables

All rows below are in the `public` schema. RLS is enabled on every listed table. “Policy count” is the current number of PostgreSQL policies attached to the table.

| Table | RLS | Policies |
|---|---:|---:|
| `cart_items` | enabled | 4 |
| `carts` | enabled | 4 |
| `inventory_batch_consumptions` | enabled | 0 |
| `inventory_batches` | enabled | 1 |
| `inventory_expiry_alerts` | enabled | 1 |
| `inventory_movements` | enabled | 1 |
| `organization_invitations` | enabled | 0 |
| `organization_memberships` | enabled | 4 |
| `organizations` | enabled | 3 |
| `product_catalog_import_batches` | enabled | 1 |
| `product_catalog_import_rows` | enabled | 1 |
| `product_catalog_provenance` | enabled | 1 |
| `product_catalog_submissions` | enabled | 3 |
| `purchase_order_dispatch_items` | enabled | 1 |
| `purchase_order_dispatches` | enabled | 1 |
| `purchase_order_items` | enabled | 1 |
| `purchase_orders` | enabled | 1 |
| `purchase_supplier_invoice_items` | enabled | 1 |
| `purchase_supplier_invoice_payments` | enabled | 1 |
| `purchase_supplier_invoices` | enabled | 1 |
| `retailer_supplier_relationships` | enabled | 1 |
| `store_inventory` | enabled | 1 |
| `store_memberships` | enabled | 4 |
| `store_monthly_report_packs` | enabled | 1 |
| `store_order_delivery_batch_items` | enabled | 0 |
| `store_order_delivery_batch_verifications` | enabled | 0 |
| `store_order_delivery_batches` | enabled | 0 |
| `store_order_delivery_verifications` | enabled | 0 |
| `supplier_group_buy_booking_items` | enabled | 1 |
| `supplier_group_buy_bookings` | enabled | 1 |
| `supplier_group_buy_campaigns` | enabled | 1 |
| `supplier_group_buy_items` | enabled | 1 |
| `supplier_invoice_adjustment_note_items` | enabled | 1 |
| `supplier_invoice_adjustment_notes` | enabled | 1 |
| `supplier_invoice_disputes` | enabled | 1 |
| `supplier_invoice_reminders` | enabled | 2 |
| `supplier_retailer_trade_terms` | enabled | 3 |

## Selected live functions present

Catalog query confirmed these relevant function names/signatures exist in `public`:

### Cart and catalogue
- `add_lokli_cart_item(p_store_id uuid, p_sku_id uuid, p_quantity numeric)`
- `update_lokli_cart_item(p_cart_item_id uuid, p_quantity numeric)`
- `get_lokli_marketplace_store_catalog(p_store_id uuid)`
- `get_lokli_marketplace_store_catalog_v2(p_store_id uuid)`
- `search_lokli_master_catalogue(p_query text, p_limit integer, p_offset integer)`

### Organization, supplier and procurement
- `get_lokli_retailer_suppliers(p_store_id uuid)`
- `get_lokli_trade_term_counterparties(p_organization_id uuid)`
- `list_lokli_supplier_directory(p_store_id uuid)`
- `save_lokli_retailer_supplier_relationship(...)`
- `record_lokli_supplier_invoice_payment(...)`
- `create_lokli_supplier_adjustment_note(...)`
- `create_lokli_supplier_adjustment_note_v2(...)`
- `respond_lokli_supplier_adjustment_note(...)`
- `open_lokli_supplier_invoice_dispute(...)`
- `resolve_lokli_supplier_invoice_dispute(...)`
- `respond_lokli_supplier_invoice_dispute(...)`
- `submit_lokli_supplier_tax_invoice(...)`
- `set_lokli_supplier_invoice_due_date(...)`
- `send_lokli_supplier_invoice_reminder(...)`

### Inventory and reporting
- `record_lokli_inventory_batch_inward(...)`
- `record_lokli_inventory_batch_inward_with_cost(...)`
- `record_lokli_inventory_movement(...)`
- `set_lokli_inventory_reorder_level(...)`
- `get_lokli_store_inventory_report(p_store_id uuid)`
- `get_lokli_store_profitability_report(p_store_id uuid, p_from_date date, p_to_date date)`
- `get_lokli_monthly_report_pack(p_store_id uuid, p_pack_id uuid)`
- `get_lokli_monthly_report_schedule(p_store_id uuid)`
- `list_lokli_monthly_report_packs(p_store_id uuid, p_limit integer)`
- `set_lokli_monthly_report_schedule(p_store_id uuid, p_enabled boolean)`

### Delivery and order workflows
- `create_lokli_order_delivery_batch(...)`
- `dispatch_lokli_order_delivery_batch(p_batch_id uuid)`
- `cancel_lokli_order_delivery_batch(p_batch_id uuid)`
- `fail_lokli_order_delivery_batch(p_batch_id uuid, p_reason text)`
- `complete_lokli_delivery_batch_verified(...)`
- `get_lokli_order_delivery_batches(p_store_order_id uuid)`
- `get_lokli_customer_delivery_batches(p_store_order_id uuid)`
- `issue_lokli_delivery_batch_otp(p_batch_id uuid)`
- `issue_lokli_delivery_otp(p_store_order_id uuid)`

The read-only function catalog also returned the SECURITY DEFINER flag for each selected function; a full function-definition and execute-grant review remains required before release.

## RLS-enabled tables with zero policies — grant evidence

These tables had RLS enabled and no attached policies at snapshot time:

| Table | Observed non-owner grants |
|---|---|
| `inventory_batch_consumptions` | `service_role`: REFERENCES, TRIGGER, TRUNCATE |
| `organization_invitations` | `anon`: REFERENCES, TRIGGER; `authenticated`: REFERENCES, TRIGGER |
| `payment_gateway_webhook_events` | `service_role`: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
| `store_order_delivery_batch_items` | `service_role`: REFERENCES, TRIGGER, TRUNCATE |
| `store_order_delivery_batch_verifications` | `service_role`: REFERENCES, TRIGGER, TRUNCATE |
| `store_order_delivery_batches` | `service_role`: REFERENCES, TRIGGER, TRUNCATE |
| `store_order_delivery_verifications` | `service_role`: REFERENCES, TRIGGER, TRUNCATE |

PostgreSQL RLS with zero policies is normally default-deny for roles subject to RLS, but this must be checked alongside effective grants, ownership, SECURITY DEFINER call paths and service-role usage. The current grant output shows no ordinary SELECT/INSERT/UPDATE/DELETE grant to `anon` or `authenticated` for these listed zero-policy tables. `organization_invitations` exposes only REFERENCES and TRIGGER among those roles, not row-reading or row-writing privileges. Do not add broad policies merely to make a policy count nonzero.

## What this evidence establishes — and does not establish

It establishes that the live database currently contains a broad set of organization/store membership, catalogue, cart, inventory, supplier, reporting and delivery objects. This is useful evidence that some live-only migration names may correspond to functionality already present in the live schema.

It does **not** establish:
- which migration SQL created or last changed each object;
- whether repository-only migrations are equivalent, superseded or unapplied;
- whether function bodies match repository source;
- whether policies and grants are safe for every caller;
- whether the same schema can be rebuilt from the repository from an empty database.

## Next verification

1. Capture full definitions for selected functions and their EXECUTE grants.
2. Capture exact policy expressions and effective table grants for the selected tables.
3. Map these objects to repository migration SQL candidates and identify unmatched schema objects.
4. Produce a schema parity report and a clean isolated staging replay.
5. Keep live database changes blocked until all four steps have evidence and backup/restore is tested.
