alter table public.inventory_movements
  add column if not exists batch_untracked_quantity numeric(14,3);

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'inventory_movements_batch_untracked_quantity_check'
      and conrelid = 'public.inventory_movements'::regclass
  ) then
    alter table public.inventory_movements
      add constraint inventory_movements_batch_untracked_quantity_check
      check (
        batch_untracked_quantity is null
        or (
          batch_untracked_quantity >= 0
          and batch_untracked_quantity <= greatest(0, -on_hand_delta)
        )
      );
  end if;
end;
$$;

create or replace function private.consume_lokli_inventory_batches()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_remaining numeric(14,3);
  v_batch record;
  v_take numeric(14,3);
begin
  if new.on_hand_delta >= 0 then
    return new;
  end if;

  -- This path updates a specific batch before recording the movement.
  -- Do not consume it a second time; record that no untracked quantity remains.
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

    if new.movement_type in ('sale', 'fulfilment') then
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
      )
      on conflict (movement_id, batch_id) do nothing;
    end if;

    v_remaining := v_remaining - v_take;
  end loop;

  -- Keep historical/untracked stock usable, but make the untracked part explicit.
  -- NULL on older rows means their batch coverage was not measured by this version.
  update public.inventory_movements
  set batch_untracked_quantity = v_remaining
  where id = new.id;

  return new;
end;
$function$;

revoke all on function private.consume_lokli_inventory_batches()
  from public, anon, authenticated;
