
-- Order lifecycle, per-line availability and auditable store-scoped events.
alter table public.store_order_items
  add column if not exists accepted_quantity numeric(14,3) not null default 0,
  add column if not exists unavailable_quantity numeric(14,3) not null default 0,
  add column if not exists reserved_quantity numeric(14,3) not null default 0,
  add column if not exists fulfilment_status text not null default 'pending';

alter table public.store_order_items
  add constraint store_order_items_fulfilment_status_check
  check (fulfilment_status in ('pending','available','partially_available','unavailable','reserved','fulfilled','released'));

alter table public.store_order_items
  add constraint store_order_items_fulfilment_quantities_check
  check (
    accepted_quantity >= 0 and unavailable_quantity >= 0 and reserved_quantity >= 0
    and accepted_quantity + unavailable_quantity <= quantity
    and reserved_quantity <= accepted_quantity
  );

create table if not exists public.store_order_events (
  id uuid primary key default gen_random_uuid(),
  store_order_id uuid not null,
  store_id uuid not null,
  event_type text not null check (event_type in (
    'accepted','rejected','preparing','ready_for_dispatch','out_for_delivery',
    'delivered','cancelled','availability_checked'
  )),
  previous_status text,
  new_status text not null,
  note text,
  metadata jsonb not null default '{}'::jsonb,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  constraint store_order_events_order_store_fk
    foreign key (store_order_id, store_id)
    references public.store_orders(id, store_id) on delete restrict,
  constraint store_order_events_note_length check (note is null or length(btrim(note)) <= 500)
);

create index if not exists store_orders_store_status_created_idx
  on public.store_orders(store_id, status, created_at desc);
create index if not exists store_order_items_order_store_idx
  on public.store_order_items(store_order_id, store_id);
create index if not exists store_order_events_order_created_idx
  on public.store_order_events(store_order_id, created_at desc);

alter table public.store_order_events enable row level security;
drop policy if exists store_order_events_read_by_permission on public.store_order_events;
create policy store_order_events_read_by_permission
  on public.store_order_events for select to authenticated
  using (private.has_store_permission(store_id, 'orders.read'));

grant select on public.store_order_events to authenticated;
revoke insert, update, delete on public.store_order_events from anon, authenticated;
grant select on public.store_order_items to authenticated;

create or replace function private.has_store_permission(p_store_id uuid, p_permission text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_org_id uuid;
begin
  if (select auth.uid()) is null or p_store_id is null or p_permission is null then
    return false;
  end if;
  if p_permission not in (
    'orders.read','orders.manage','inventory.read','inventory.history.read','inventory.adjust',
    'pos.sell','offers.manage','customers.read','khata.manage',
    'reports.read','team.manage','store.settings.manage'
  ) then return false; end if;

  select s.organization_id into v_org_id
  from public.stores s
  join public.organizations o on o.id = s.organization_id
  where s.id = p_store_id
    and o.organization_type = 'retailer'
    and o.status <> 'suspended'
    and s.status <> 'suspended';

  if v_org_id is null then return false; end if;
  if private.has_org_role(v_org_id, array['owner','admin']::text[]) then return true; end if;

  case p_permission
    when 'orders.read' then return private.has_store_role(p_store_id, array['owner','admin','manager','cashier']::text[]);
    when 'orders.manage' then return private.has_store_role(p_store_id, array['owner','admin','manager']::text[]);
    when 'inventory.read' then return private.has_store_role(p_store_id, array['owner','admin','manager','cashier','stock_manager','viewer']::text[]);
    when 'inventory.history.read' then return private.has_store_role(p_store_id, array['owner','admin','manager','stock_manager']::text[]);
    when 'inventory.adjust' then return private.has_store_role(p_store_id, array['owner','admin','manager','stock_manager']::text[]);
    when 'pos.sell' then return private.has_store_role(p_store_id, array['owner','admin','manager','cashier']::text[]);
    when 'offers.manage' then return private.has_store_role(p_store_id, array['owner','admin','manager','stock_manager']::text[]);
    when 'customers.read' then return private.has_store_role(p_store_id, array['owner','admin','manager','cashier']::text[]);
    when 'khata.manage' then return private.has_store_role(p_store_id, array['owner','admin','manager']::text[]);
    when 'reports.read' then return private.has_store_role(p_store_id, array['owner','admin','manager']::text[]);
    when 'team.manage' then return private.has_store_role(p_store_id, array['owner','admin','manager']::text[]);
    when 'store.settings.manage' then return private.has_store_role(p_store_id, array['owner','admin','manager']::text[]);
    else return false;
  end case;
end;
$function$;

create or replace function public.manage_lokli_store_order(
  p_store_order_id uuid,
  p_action text,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := (select auth.uid());
  v_order public.store_orders%rowtype;
  v_item record;
  v_inventory public.store_inventory%rowtype;
  v_available numeric(14,3);
  v_accept numeric(14,3);
  v_unavailable numeric(14,3);
  v_previous_status text;
  v_reserved_total numeric(14,3) := 0;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_store_order_id is null or p_action not in (
    'accept','reject','preparing','ready_for_dispatch','out_for_delivery','delivered','cancel'
  ) then
    raise exception 'Invalid order action' using errcode = '22023';
  end if;
  if p_note is not null and length(btrim(p_note)) > 500 then
    raise exception 'Note must be 500 characters or fewer' using errcode = '22023';
  end if;

  select * into v_order
  from public.store_orders
  where id = p_store_order_id
  for update;

  if not found then raise exception 'Order not found' using errcode = 'P0002'; end if;
  if not private.has_store_permission(v_order.store_id, 'orders.manage') then
    raise exception 'You do not have permission to manage orders for this store' using errcode = '42501';
  end if;

  v_previous_status := v_order.status;

  if p_action = 'accept' then
    if v_order.status <> 'placed' then
      raise exception 'Only newly placed orders can be accepted' using errcode = '23514';
    end if;

    for v_item in
      select oi.id, oi.sku_id, oi.quantity
      from public.store_order_items oi
      where oi.store_order_id = v_order.id and oi.store_id = v_order.store_id
      order by oi.id
      for update
    loop
      v_accept := 0;
      if v_item.sku_id is not null then
        insert into public.store_inventory(store_id, sku_id)
        values (v_order.store_id, v_item.sku_id)
        on conflict (store_id, sku_id) do nothing;

        select * into v_inventory
        from public.store_inventory
        where store_id = v_order.store_id and sku_id = v_item.sku_id
        for update;

        v_available := greatest(0, v_inventory.on_hand_quantity - v_inventory.reserved_quantity);
        v_accept := least(v_item.quantity, v_available);
      end if;
      v_unavailable := v_item.quantity - v_accept;

      if v_accept > 0 then
        perform public.record_lokli_inventory_movement(
          v_order.store_id, v_item.sku_id, 'reservation', v_accept,
          'store_order', v_order.id, 'Order accepted; stock reserved'
        );
      end if;

      update public.store_order_items
      set accepted_quantity = v_accept,
          unavailable_quantity = v_unavailable,
          reserved_quantity = v_accept,
          fulfilment_status = case
            when v_accept = 0 then 'unavailable'
            when v_unavailable = 0 then 'reserved'
            else 'partially_available'
          end
      where id = v_item.id;

      v_reserved_total := v_reserved_total + v_accept;
    end loop;

    update public.store_orders
    set status = 'accepted', accepted_at = now(), updated_at = now()
    where id = v_order.id;

  elsif p_action = 'reject' then
    if v_order.status <> 'placed' then
      raise exception 'Only newly placed orders can be rejected' using errcode = '23514';
    end if;
    update public.store_orders set status='rejected', cancelled_at=now(), updated_at=now()
    where id=v_order.id;

  elsif p_action = 'preparing' then
    if v_order.status <> 'accepted' then raise exception 'Order must be accepted before preparation' using errcode='23514'; end if;
    update public.store_orders set status='preparing', updated_at=now() where id=v_order.id;

  elsif p_action = 'ready_for_dispatch' then
    if v_order.status <> 'preparing' then raise exception 'Order must be preparing before it is marked ready' using errcode='23514'; end if;
    update public.store_orders set status='ready_for_dispatch', updated_at=now() where id=v_order.id;

  elsif p_action = 'out_for_delivery' then
    if v_order.status <> 'ready_for_dispatch' then raise exception 'Order must be ready before dispatch' using errcode='23514'; end if;
    update public.store_orders set status='out_for_delivery', updated_at=now() where id=v_order.id;

  elsif p_action = 'delivered' then
    if v_order.status <> 'out_for_delivery' then raise exception 'Only dispatched orders can be marked delivered' using errcode='23514'; end if;
    update public.store_orders set status='delivered', delivered_at=now(), updated_at=now() where id=v_order.id;
    update public.store_order_items
    set fulfilment_status = case when reserved_quantity > 0 then 'fulfilled' else fulfilment_status end
    where store_order_id=v_order.id and store_id=v_order.store_id;

  elsif p_action = 'cancel' then
    if v_order.status not in ('accepted','preparing','ready_for_dispatch') then
      raise exception 'This order can no longer be cancelled from its current status' using errcode='23514';
    end if;
    for v_item in
      select oi.id, oi.sku_id, oi.reserved_quantity
      from public.store_order_items oi
      where oi.store_order_id=v_order.id and oi.store_id=v_order.store_id
        and oi.reserved_quantity > 0
      order by oi.id
      for update
    loop
      perform public.record_lokli_inventory_movement(
        v_order.store_id, v_item.sku_id, 'release', v_item.reserved_quantity,
        'store_order', v_order.id, 'Order cancelled; reservation released'
      );
      update public.store_order_items
      set reserved_quantity=0, fulfilment_status='released'
      where id=v_item.id;
    end loop;
    update public.store_orders set status='cancelled', cancelled_at=now(), updated_at=now()
    where id=v_order.id;
  end if;

  insert into public.store_order_events(
    store_order_id, store_id, event_type, previous_status, new_status, note, metadata, created_by
  ) values (
    v_order.id, v_order.store_id,
    case when p_action='cancel' then 'cancelled' else p_action end,
    v_previous_status,
    case when p_action='cancel' then 'cancelled'
         when p_action='reject' then 'rejected'
         when p_action='accept' then 'accepted'
         else p_action end,
    nullif(btrim(p_note), ''),
    jsonb_build_object('reserved_quantity', v_reserved_total),
    v_user_id
  );

  return jsonb_build_object(
    'store_order_id', v_order.id,
    'store_id', v_order.store_id,
    'previous_status', v_previous_status,
    'status', case when p_action='cancel' then 'cancelled'
                   when p_action='reject' then 'rejected'
                   when p_action='accept' then 'accepted'
                   else p_action end,
    'reserved_quantity', v_reserved_total
  );
end;
$function$;

revoke all on function public.manage_lokli_store_order(uuid,text,text) from public, anon;
grant execute on function public.manage_lokli_store_order(uuid,text,text) to authenticated;
