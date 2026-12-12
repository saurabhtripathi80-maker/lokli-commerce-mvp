-- Record FIFO batch depletion for every negative physical-stock movement.
-- Fail closed when eligible batch coverage is insufficient. Opening stock in a
-- populated environment must first be represented by explicitly reviewed
-- opening-balance batches; never infer legacy stock from an aggregate difference.
-- Preserve the special batch_expiry_writeoff branch until its caller contract
-- has been independently proven.
CREATE OR REPLACE FUNCTION private.consume_lokli_inventory_batches()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
declare
  v_remaining numeric(14,3);
  v_batch record;
  v_take numeric(14,3);
begin
  if new.on_hand_delta >= 0 then
    return new;
  end if;

  -- Legacy special path retained unchanged pending complete caller audit.
  if new.reference_type = 'batch_expiry_writeoff' then
    update public.inventory_movements
    set batch_untracked_quantity = 0
    where id = new.id;
    return new;
  end if;

  v_remaining := abs(new.on_hand_delta);

  for v_batch in
    select b.id, b.remaining_quantity, b.unit_cost_paise
    from public.inventory_batches b
    where b.store_id = new.store_id
      and b.sku_id = new.sku_id
      and b.remaining_quantity > 0
      and (
        (
          new.movement_type in ('sale', 'fulfilment')
          and (
            b.expires_on is null
            or b.expires_on >= ((now() at time zone 'Asia/Kolkata')::date)
          )
        )
        or (
          new.movement_type = 'expiry'
          and b.expires_on <= ((now() at time zone 'Asia/Kolkata')::date)
        )
        or new.movement_type in ('damage', 'adjustment')
      )
    order by b.expires_on asc nulls last, b.created_at asc, b.id
    for update
  loop
    exit when v_remaining <= 0;

    v_take := least(v_remaining, v_batch.remaining_quantity);

    update public.inventory_batches
    set remaining_quantity = remaining_quantity - v_take
    where id = v_batch.id;

    -- Keep the depletion ledger aligned with every consumed batch. Unknown
    -- acquisition cost remains NULL; it is never converted to zero.
    insert into public.inventory_batch_consumptions (
      movement_id,
      batch_id,
      store_id,
      sku_id,
      quantity,
      unit_cost_paise,
      cost_total_paise
    )
    values (
      new.id,
      v_batch.id,
      new.store_id,
      new.sku_id,
      v_take,
      v_batch.unit_cost_paise,
      case
        when v_batch.unit_cost_paise is null then null
        else round(v_batch.unit_cost_paise * v_take)::bigint
      end
    );

    v_remaining := v_remaining - v_take;
  end loop;

  -- Raising inside this AFTER INSERT trigger rolls back the movement insert,
  -- aggregate balance update, batch decrements and consumption rows together.
  if v_remaining > 0 then
    raise exception 'Insufficient eligible batch quantity for inventory movement (uncovered quantity: %)', v_remaining
      using errcode = '23514';
  end if;

  update public.inventory_movements
  set batch_untracked_quantity = 0
  where id = new.id;

  return new;
end;
$function$;
