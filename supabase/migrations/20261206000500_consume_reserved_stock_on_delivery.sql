
alter table public.inventory_movements
  drop constraint if exists inventory_movements_movement_type_check;
alter table public.inventory_movements
  add constraint inventory_movements_movement_type_check
  check (movement_type = any (array['inward','sale','return','damage','expiry','adjustment','reservation','release','fulfilment']));

alter table public.inventory_movements
  drop constraint if exists inventory_movements_effect_valid;
alter table public.inventory_movements
  add constraint inventory_movements_effect_valid
  check (
    ((movement_type in ('inward','return')) and quantity > 0 and on_hand_delta = quantity and reserved_delta = 0)
    or ((movement_type in ('sale','damage','expiry')) and quantity > 0 and on_hand_delta = -quantity and reserved_delta = 0)
    or (movement_type = 'reservation' and quantity > 0 and on_hand_delta = 0 and reserved_delta = quantity)
    or (movement_type = 'release' and quantity > 0 and on_hand_delta = 0 and reserved_delta = -quantity)
    or (movement_type = 'fulfilment' and quantity > 0 and on_hand_delta = -quantity and reserved_delta = -quantity)
    or (movement_type = 'adjustment' and on_hand_delta = quantity and reserved_delta = 0)
  );

create or replace function private.consume_reserved_order_stock_on_delivery()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_item record;
  v_updated integer;
begin
  if new.event_type <> 'delivered' then return new; end if;

  for v_item in
    select oi.id, oi.sku_id, oi.reserved_quantity
    from public.store_order_items oi
    where oi.store_order_id = new.store_order_id
      and oi.store_id = new.store_id
      and oi.reserved_quantity > 0
      and oi.sku_id is not null
    order by oi.sku_id, oi.id
    for update
  loop
    update public.store_inventory
    set on_hand_quantity = on_hand_quantity - v_item.reserved_quantity,
        reserved_quantity = reserved_quantity - v_item.reserved_quantity,
        updated_at = now()
    where store_id = new.store_id
      and sku_id = v_item.sku_id
      and on_hand_quantity >= v_item.reserved_quantity
      and reserved_quantity >= v_item.reserved_quantity;

    get diagnostics v_updated = row_count;
    if v_updated <> 1 then
      raise exception 'Reserved stock could not be fulfilled for SKU %', v_item.sku_id using errcode = '23514';
    end if;

    insert into public.inventory_movements(
      store_id, sku_id, movement_type, quantity, on_hand_delta, reserved_delta,
      reference_type, reference_id, note, created_by
    ) values (
      new.store_id, v_item.sku_id, 'fulfilment', v_item.reserved_quantity,
      -v_item.reserved_quantity, -v_item.reserved_quantity,
      'store_order', new.store_order_id, 'Delivered order; reserved stock consumed', new.created_by
    );

    update public.store_order_items
    set reserved_quantity = 0, fulfilment_status = 'fulfilled'
    where id = v_item.id;
  end loop;
  return new;
end;
$function$;

revoke all on function private.consume_reserved_order_stock_on_delivery() from public, anon, authenticated;

drop trigger if exists store_order_delivery_consumes_reserved_stock on public.store_order_events;
create trigger store_order_delivery_consumes_reserved_stock
after insert on public.store_order_events
for each row execute function private.consume_reserved_order_stock_on_delivery();
