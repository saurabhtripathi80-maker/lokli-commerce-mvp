-- Lokli store-wise inventory foundation.
-- Stock is store-specific. Checkout does not reserve stock; reservation happens only
-- when a retailer workflow explicitly invokes the reservation movement.

create table public.store_inventory (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null,
  sku_id uuid not null references public.product_skus(id) on delete restrict,
  on_hand_quantity numeric(14,3) not null default 0,
  reserved_quantity numeric(14,3) not null default 0,
  reorder_level numeric(14,3) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint store_inventory_store_sku_unique unique (store_id, sku_id),
  constraint store_inventory_store_id_fkey foreign key (store_id)
    references public.stores(id) on delete restrict,
  constraint store_inventory_on_hand_nonnegative check (on_hand_quantity >= 0),
  constraint store_inventory_reserved_nonnegative check (reserved_quantity >= 0),
  constraint store_inventory_reserved_not_over_on_hand check (reserved_quantity <= on_hand_quantity),
  constraint store_inventory_reorder_nonnegative check (reorder_level >= 0)
);

create index store_inventory_store_idx on public.store_inventory(store_id);
create index store_inventory_sku_idx on public.store_inventory(sku_id);
create index store_inventory_reorder_idx
  on public.store_inventory(store_id, sku_id)
  where on_hand_quantity - reserved_quantity <= reorder_level;

comment on table public.store_inventory is
  'Current stock balance per store and SKU. Quantities support fractional-weight goods.';
comment on column public.store_inventory.on_hand_quantity is
  'Physical quantity currently held by this store.';
comment on column public.store_inventory.reserved_quantity is
  'Quantity held for accepted/confirmed fulfilment and unavailable to other sales.';
comment on column public.store_inventory.reorder_level is
  'Store-defined low-stock threshold; zero disables the reorder alert.';

create table public.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null,
  sku_id uuid not null,
  movement_type text not null check (movement_type in (
    'inward', 'sale', 'return', 'damage', 'expiry',
    'adjustment', 'reservation', 'release'
  )),
  quantity numeric(14,3) not null check (quantity <> 0),
  on_hand_delta numeric(14,3) not null default 0,
  reserved_delta numeric(14,3) not null default 0,
  reference_type text,
  reference_id uuid,
  note text,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  constraint inventory_movements_store_sku_fkey
    foreign key (store_id, sku_id)
    references public.store_inventory(store_id, sku_id) on delete restrict,
  constraint inventory_movements_note_length
    check (note is null or length(btrim(note)) <= 500),
  constraint inventory_movements_reference_type_length
    check (reference_type is null or length(btrim(reference_type)) <= 40),
  constraint inventory_movements_effect_valid check (
    (movement_type in ('inward', 'return') and quantity > 0 and on_hand_delta = quantity and reserved_delta = 0)
    or (movement_type in ('sale', 'damage', 'expiry') and quantity > 0 and on_hand_delta = -quantity and reserved_delta = 0)
    or (movement_type = 'reservation' and quantity > 0 and on_hand_delta = 0 and reserved_delta = quantity)
    or (movement_type = 'release' and quantity > 0 and on_hand_delta = 0 and reserved_delta = -quantity)
    or (movement_type = 'adjustment' and on_hand_delta = quantity and reserved_delta = 0)
  )
);

create index inventory_movements_store_created_idx
  on public.inventory_movements(store_id, created_at desc);
create index inventory_movements_sku_created_idx
  on public.inventory_movements(store_id, sku_id, created_at desc);
create index inventory_movements_reference_idx
  on public.inventory_movements(reference_type, reference_id)
  where reference_id is not null;

comment on table public.inventory_movements is
  'Append-only audit ledger for all stock and reservation changes.';

alter table public.store_inventory enable row level security;
alter table public.inventory_movements enable row level security;

create policy "Store inventory visible to authorized store and organization members"
on public.store_inventory for select to authenticated
using (
  private.has_store_role(store_id, array['owner','admin','manager','cashier','stock_manager','viewer']::text[])
  or exists (
    select 1 from public.stores s
    where s.id = store_inventory.store_id
      and private.has_org_role(s.organization_id, array['owner','admin']::text[])
  )
);

create policy "Inventory movement ledger visible to authorized store and organization members"
on public.inventory_movements for select to authenticated
using (
  private.has_store_role(store_id, array['owner','admin','manager','cashier','stock_manager','viewer']::text[])
  or exists (
    select 1 from public.stores s
    where s.id = inventory_movements.store_id
      and private.has_org_role(s.organization_id, array['owner','admin']::text[])
  )
);

revoke all on public.store_inventory from anon, authenticated;
revoke all on public.inventory_movements from anon, authenticated;
grant select on public.store_inventory to authenticated;
grant select on public.inventory_movements to authenticated;

create or replace function public.record_lokli_inventory_movement(
  p_store_id uuid,
  p_sku_id uuid,
  p_movement_type text,
  p_quantity numeric,
  p_reference_type text default null,
  p_reference_id uuid default null,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := (select auth.uid());
  v_org_id uuid;
  v_role_allowed boolean := false;
  v_inventory_id uuid;
  v_on_hand numeric(14,3);
  v_reserved numeric(14,3);
  v_on_hand_delta numeric(14,3) := 0;
  v_reserved_delta numeric(14,3) := 0;
  v_role_owner_admin boolean := false;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if p_store_id is null or p_sku_id is null or p_movement_type is null or p_quantity is null then
    raise exception 'Store, SKU, movement type and quantity are required' using errcode = '22023';
  end if;

  if p_quantity = 0 or p_quantity <> pg_catalog.round(p_quantity, 3) then
    raise exception 'Quantity must be non-zero and have at most three decimal places' using errcode = '22023';
  end if;

  if p_note is not null and length(btrim(p_note)) > 500 then
    raise exception 'Note must be 500 characters or fewer' using errcode = '22023';
  end if;

  if p_reference_type is not null and length(btrim(p_reference_type)) > 40 then
    raise exception 'Reference type must be 40 characters or fewer' using errcode = '22023';
  end if;

  select s.organization_id into v_org_id
  from public.stores s
  join public.organizations o on o.id = s.organization_id
  where s.id = p_store_id
    and o.organization_type = 'retailer'
    and o.status <> 'suspended'
    and s.status <> 'suspended';

  if v_org_id is null then
    raise exception 'Retailer store not found or unavailable' using errcode = 'P0002';
  end if;

  v_role_owner_admin := private.has_org_role(v_org_id, array['owner','admin']::text[]);

  if not v_role_owner_admin then
    if p_movement_type = 'sale' then
      v_role_allowed := private.has_store_role(p_store_id, array['owner','admin','manager','cashier']::text[]);
    else
      v_role_allowed := private.has_store_role(p_store_id, array['owner','admin','manager','stock_manager']::text[]);
    end if;
  else
    v_role_allowed := true;
  end if;

  if not v_role_allowed then
    raise exception 'You do not have permission to record this inventory movement' using errcode = '42501';
  end if;

  if p_movement_type not in ('inward','sale','return','damage','expiry','adjustment','reservation','release') then
    raise exception 'Unsupported inventory movement type' using errcode = '22023';
  end if;

  if p_movement_type = 'adjustment' then
    v_on_hand_delta := p_quantity;
  elsif p_movement_type in ('inward','return') then
    if p_quantity < 0 then
      raise exception 'Inward and return quantities must be positive' using errcode = '22023';
    end if;
    v_on_hand_delta := p_quantity;
  elsif p_movement_type in ('sale','damage','expiry') then
    if p_quantity < 0 then
      raise exception 'Sale, damage and expiry quantities must be positive' using errcode = '22023';
    end if;
    v_on_hand_delta := -p_quantity;
  elsif p_movement_type = 'reservation' then
    if p_quantity < 0 then
      raise exception 'Reservation quantity must be positive' using errcode = '22023';
    end if;
    v_reserved_delta := p_quantity;
  elsif p_movement_type = 'release' then
    if p_quantity < 0 then
      raise exception 'Release quantity must be positive' using errcode = '22023';
    end if;
    v_reserved_delta := -p_quantity;
  end if;

  insert into public.store_inventory(store_id, sku_id)
  values (p_store_id, p_sku_id)
  on conflict (store_id, sku_id) do nothing;

  select i.id, i.on_hand_quantity, i.reserved_quantity
  into v_inventory_id, v_on_hand, v_reserved
  from public.store_inventory i
  where i.store_id = p_store_id and i.sku_id = p_sku_id
  for update;

  if v_on_hand + v_on_hand_delta < 0 then
    raise exception 'Insufficient physical stock for this movement' using errcode = '23514';
  end if;

  if v_reserved + v_reserved_delta < 0 then
    raise exception 'Release quantity exceeds reserved stock' using errcode = '23514';
  end if;

  if v_reserved + v_reserved_delta > v_on_hand + v_on_hand_delta then
    raise exception 'Available stock cannot become negative while reservations exist' using errcode = '23514';
  end if;

  update public.store_inventory
  set on_hand_quantity = v_on_hand + v_on_hand_delta,
      reserved_quantity = v_reserved + v_reserved_delta,
      updated_at = pg_catalog.now()
  where id = v_inventory_id;

  insert into public.inventory_movements(
    store_id, sku_id, movement_type, quantity,
    on_hand_delta, reserved_delta, reference_type,
    reference_id, note, created_by
  ) values (
    p_store_id, p_sku_id, p_movement_type, p_quantity,
    v_on_hand_delta, v_reserved_delta, nullif(btrim(p_reference_type), ''),
    p_reference_id, nullif(btrim(p_note), ''), v_user_id
  );

  return pg_catalog.jsonb_build_object(
    'inventory_id', v_inventory_id,
    'store_id', p_store_id,
    'sku_id', p_sku_id,
    'movement_type', p_movement_type,
    'quantity', p_quantity,
    'on_hand_quantity', v_on_hand + v_on_hand_delta,
    'reserved_quantity', v_reserved + v_reserved_delta,
    'available_quantity', v_on_hand + v_on_hand_delta - v_reserved - v_reserved_delta
  );
end;
$function$;

revoke all on function public.record_lokli_inventory_movement(uuid, uuid, text, numeric, text, uuid, text) from public, anon;
grant execute on function public.record_lokli_inventory_movement(uuid, uuid, text, numeric, text, uuid, text) to authenticated;
