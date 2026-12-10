-- Link supplier GRN inventory batches to the exact inward movement.
-- GRN batches are inserted before their aggregate SKU inward movement; this
-- trigger fills source_movement_id once that movement is recorded.
create or replace function private.link_lokli_grn_batches_to_source_movement()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if new.movement_type <> 'inward'
     or new.reference_type is distinct from 'supplier_grn'
     or new.reference_id is null then
    return new;
  end if;

  update public.inventory_batches b
  set source_movement_id = new.id
  from public.purchase_goods_receipt_items ri
  where ri.goods_receipt_id = new.reference_id
    and ri.store_id = new.store_id
    and ri.sku_id = new.sku_id
    and b.goods_receipt_item_id = ri.id
    and b.store_id = new.store_id
    and b.sku_id = new.sku_id
    and b.source_movement_id is null;

  return new;
end;
$function$;

revoke all on function private.link_lokli_grn_batches_to_source_movement() from public, anon, authenticated;

drop trigger if exists inventory_movements_link_grn_batches on public.inventory_movements;
create trigger inventory_movements_link_grn_batches
after insert on public.inventory_movements
for each row
execute function private.link_lokli_grn_batches_to_source_movement();

comment on function private.link_lokli_grn_batches_to_source_movement()
is 'Links supplier GRN inventory batches to their corresponding aggregate inward movement for audit provenance.';
