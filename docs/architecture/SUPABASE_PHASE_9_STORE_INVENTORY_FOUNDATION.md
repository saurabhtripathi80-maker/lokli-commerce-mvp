# Lokli Store-wise Inventory Foundation

## Status

The database foundation is applied to Supabase project `lokli-dev`. The current application does not yet read or write these tables; frontend/tRPC integration and authenticated end-to-end testing remain pending.

## Data model

- `store_inventory`: one balance per `store_id + sku_id`; stores never share a stock balance.
- `inventory_movements`: append-only audit ledger with movement type, quantity, on-hand delta, reserved delta, optional business reference, actor and timestamp.
- Quantities use three decimal places to support loose-weight items.
- Reorder threshold is store-specific. A zero threshold disables low-stock alerts.

## Movement types

| Type | On-hand change | Reserved change |
|---|---:|---:|
| inward | +quantity | 0 |
| return | +quantity | 0 |
| sale | -quantity | 0 |
| damage | -quantity | 0 |
| expiry | -quantity | 0 |
| adjustment | signed quantity | 0 |
| reservation | 0 | +quantity |
| release | 0 | -quantity |

The database function updates the balance and writes the ledger row in one transaction. It prevents negative physical stock, releasing more than reserved, and reducing physical stock below the reserved amount.

## Order and stock lifecycle decision

A customer's cart/checkout does **not** reserve stock. Lokli's intended retailer workflow is to let the store review an incoming order, check actual availability, and then accept/confirm the available quantities. The retailer acceptance workflow should create reservations; billing/fulfilment should later convert the appropriate reserved quantity into a sale movement. Rejected or cancelled quantities should be released.

This migration provides the primitives for that workflow but does not yet connect them to order acceptance, billing, cancellation, or POS. Do not describe stock as automatically synchronized with orders until those integrations and tests are complete.

## Access controls

- RLS is enabled on both tables.
- Authenticated users receive read-only table privileges; anonymous users receive none.
- Store membership and organization owner/admin checks scope reads to authorized stores.
- Stock changes are made through `record_lokli_inventory_movement`, not direct table writes.
- The RPC requires a signed-in user, validates store and role scope, uses a fixed empty search path, and is executable only by `authenticated`.
- Supabase security advisor reports the expected warning for an authenticated-callable SECURITY DEFINER RPC. Review the function carefully before production exposure.

## Verification and remaining work

- Tables and RLS policies exist in `lokli-dev`.
- Authenticated SELECT is granted; authenticated INSERT/UPDATE and anonymous SELECT are denied.
- RPC is SECURITY DEFINER with empty search_path; execute is denied to anon and PUBLIC.
- Current stock and movement tables are empty.
- No test users, retailer organizations, stores or SKUs exist yet, so a real authenticated movement test is not possible.
- Next: wire inventory UI/API, implement order-acceptance reservation and billing conversion, then run cross-store isolation and movement lifecycle tests with dedicated test accounts.
