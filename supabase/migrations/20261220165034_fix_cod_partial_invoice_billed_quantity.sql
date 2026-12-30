-- Advance billed_quantity on every COD partial invoice so later invoices
-- can bill the true remaining reserved quantity and eventually close the order.
do $migration$
declare
  v_definition text;
  v_updated text;
begin
  v_definition := pg_catalog.pg_get_functiondef(
    'private.create_lokli_order_pos_partial_sale(uuid,uuid,jsonb,text)'::regprocedure
  );

  if position('billed_quantity = oi.billed_quantity +' in v_definition) > 0 then
    return;
  end if;

  v_updated := pg_catalog.replace(
    v_definition,
    $old$
    update public.store_order_items oi
    set reserved_quantity = oi.reserved_quantity - (v_item.value->>'quantity')::numeric,
        fulfilment_status = case
          when oi.billed_quantity >= oi.accepted_quantity then 'billed'
          else 'reserved'
        end
    where oi.id = (v_item.value->>'source_store_order_item_id')::uuid
      and oi.store_order_id = v_order.id
      and oi.store_id = v_order.store_id;
$old$,
    $new$
    update public.store_order_items oi
    set reserved_quantity = oi.reserved_quantity - (v_item.value->>'quantity')::numeric,
        billed_quantity = oi.billed_quantity + (v_item.value->>'quantity')::numeric,
        fulfilment_status = case
          when oi.billed_quantity + (v_item.value->>'quantity')::numeric >= oi.accepted_quantity then 'billed'
          else 'reserved'
        end
    where oi.id = (v_item.value->>'source_store_order_item_id')::uuid
      and oi.store_order_id = v_order.id
      and oi.store_id = v_order.store_id;
$new$
  );

  if v_updated = v_definition then
    raise exception 'Could not locate the COD partial invoice item-progress update; refusing an unsafe migration';
  end if;

  execute v_updated;
end
$migration$;
