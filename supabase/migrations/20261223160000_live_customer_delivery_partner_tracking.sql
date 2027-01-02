-- Live delivery partner location sharing, scoped to the assigned partner and order owner.
create table if not exists public.store_order_delivery_locations (
  store_order_id uuid primary key references public.store_orders(id) on delete cascade,
  store_id uuid not null references public.stores(id) on delete cascade,
  delivery_partner_user_id uuid not null references auth.users(id) on delete cascade,
  latitude numeric(10,7) not null check (latitude between -90 and 90),
  longitude numeric(10,7) not null check (longitude between -180 and 180),
  accuracy_m numeric(8,2) check (accuracy_m is null or (accuracy_m >= 0 and accuracy_m <= 10000)),
  recorded_at timestamptz not null default now()
);

create index if not exists store_order_delivery_locations_store_recorded_idx
  on public.store_order_delivery_locations(store_id, recorded_at desc);

alter table public.store_order_delivery_locations enable row level security;
revoke all on table public.store_order_delivery_locations from public, anon, authenticated;

create or replace function public.update_lokli_delivery_location(
  p_store_order_id uuid,
  p_latitude numeric,
  p_longitude numeric,
  p_accuracy_m numeric default null
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_user uuid := (select auth.uid());
  v_order public.store_orders%rowtype;
begin
  if v_user is null then
    raise exception 'Authentication required' using errcode='42501';
  end if;
  if p_store_order_id is null
     or p_latitude is null or p_latitude not between -90 and 90
     or p_longitude is null or p_longitude not between -180 and 180
     or (p_accuracy_m is not null and (p_accuracy_m < 0 or p_accuracy_m > 10000)) then
    raise exception 'Valid delivery coordinates are required' using errcode='22023';
  end if;

  select * into v_order
  from public.store_orders
  where id=p_store_order_id
  for share;

  if not found then
    raise exception 'Store order not found' using errcode='P0002';
  end if;
  if v_order.delivery_assignee_user_id is distinct from v_user then
    raise exception 'Only the assigned delivery partner can share this order location' using errcode='42501';
  end if;
  if v_order.status <> 'out_for_delivery' then
    raise exception 'Location sharing is available only while the order is out for delivery' using errcode='23514';
  end if;

  insert into public.store_order_delivery_locations(
    store_order_id,store_id,delivery_partner_user_id,latitude,longitude,accuracy_m,recorded_at
  ) values (
    v_order.id,v_order.store_id,v_user,p_latitude,p_longitude,p_accuracy_m,now()
  )
  on conflict(store_order_id) do update set
    store_id=excluded.store_id,
    delivery_partner_user_id=excluded.delivery_partner_user_id,
    latitude=excluded.latitude,
    longitude=excluded.longitude,
    accuracy_m=excluded.accuracy_m,
    recorded_at=excluded.recorded_at;

  return jsonb_build_object('store_order_id',v_order.id,'recorded_at',now());
end;
$function$;

create or replace function public.get_lokli_customer_delivery_tracking(p_store_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_user uuid := (select auth.uid());
  v_order public.store_orders%rowtype;
  v_store public.stores%rowtype;
  v_partner_name text;
  v_location public.store_order_delivery_locations%rowtype;
begin
  if v_user is null then
    raise exception 'Authentication required' using errcode='42501';
  end if;

  select * into v_order
  from public.store_orders
  where id=p_store_order_id and customer_id=v_user
  for share;

  if not found then
    raise exception 'Store order not found' using errcode='P0002';
  end if;

  select * into v_store from public.stores where id=v_order.store_id;
  select p.full_name into v_partner_name
  from public.profiles p
  where p.id=v_order.delivery_assignee_user_id;

  select * into v_location
  from public.store_order_delivery_locations l
  where l.store_order_id=v_order.id
    and l.store_id=v_order.store_id
    and l.delivery_partner_user_id=v_order.delivery_assignee_user_id;

  return jsonb_build_object(
    'order_status',v_order.status,
    'delivery_partner_name',v_partner_name,
    'latitude',case when v_order.status='out_for_delivery' then v_location.latitude else null end,
    'longitude',case when v_order.status='out_for_delivery' then v_location.longitude else null end,
    'accuracy_m',case when v_order.status='out_for_delivery' then v_location.accuracy_m else null end,
    'recorded_at',case when v_order.status='out_for_delivery' then v_location.recorded_at else null end,
    'store_latitude',v_store.latitude,
    'store_longitude',v_store.longitude,
    'destination',v_order.delivery_address_snapshot
  );
end;
$function$;

revoke all on function public.update_lokli_delivery_location(uuid,numeric,numeric,numeric) from public,anon;
revoke all on function public.get_lokli_customer_delivery_tracking(uuid) from public,anon;
grant execute on function public.update_lokli_delivery_location(uuid,numeric,numeric,numeric) to authenticated;
grant execute on function public.get_lokli_customer_delivery_tracking(uuid) to authenticated;
