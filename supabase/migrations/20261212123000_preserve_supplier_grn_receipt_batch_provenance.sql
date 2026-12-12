-- Supplier GRNs may contain multiple lots for one SKU and one aggregate stock movement.
-- goods_receipt_item_id is the durable one-to-many provenance link for these lots.
-- Do not copy the aggregate movement id into inventory_batches.source_movement_id:
-- that column is intentionally unique and remains for one-batch inward paths.
--
-- Preserve the one-posting-per-receipt/SKU invariant at the movement ledger,
-- so leaving batch source_movement_id unset cannot permit a replayed GRN.
create unique index if not exists inventory_movements_supplier_grn_once_per_sku_uidx
  on public.inventory_movements (store_id, reference_id, sku_id)
  where movement_type = 'inward'
    and reference_type = 'supplier_grn'
    and reference_id is not null;

create or replace function private.link_lokli_grn_batches_to_source_movement()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  -- Receipt-backed batches are already linked through goods_receipt_item_id.
  -- Updating source_movement_id here would assign the same aggregate movement
  -- to every lot for this receipt/SKU and violate its unique index.
  return new;
end;
$function$;

revoke all on function private.link_lokli_grn_batches_to_source_movement()
  from public, anon, authenticated;
