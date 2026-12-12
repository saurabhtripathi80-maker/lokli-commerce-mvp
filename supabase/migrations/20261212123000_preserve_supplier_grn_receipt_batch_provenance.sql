-- Supplier GRNs may contain multiple lots for one SKU and one aggregate stock movement.
-- goods_receipt_item_id is the durable one-to-many provenance link for these lots.
-- Do not copy the aggregate movement id into inventory_batches.source_movement_id:
-- that column is intentionally unique and remains for one-batch inward paths.
create or replace function private.link_lokli_grn_batches_to_source_movement()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  -- Keep the trigger attached for compatibility with existing deployments,
  -- but receipt-backed batches are already linked through goods_receipt_item_id.
  -- Updating source_movement_id here would assign the same movement to every
  -- lot for this receipt/SKU and violate inventory_batches_source_movement_uidx.
  return new;
end;
$function$;

revoke all on function private.link_lokli_grn_batches_to_source_movement()
  from public, anon, authenticated;
