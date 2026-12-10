alter table public.store_orders
  add column if not exists delivery_assignee_user_id uuid references auth.users(id) on delete set null,
  add column if not exists delivery_assigned_at timestamptz;

create index if not exists store_orders_delivery_queue_idx
  on public.store_orders (store_id, status, created_at desc)
  where status in ('ready_for_dispatch','out_for_delivery');

create or replace function public.get_lokli_delivery_queue(p_store_id uuid)
returns table (
  store_order_id uuid, order_number text, status text, payment_status text, billing_status text,
  grand_total_paise bigint, created_at timestamptz, delivery_address_snapshot jsonb, customer_note text,
  delivery_assignee_user_id uuid, delivery_assignee_name text, delivery_assignee_phone text
)
language plpgsql security definer set search_path=''
as $function$
declare v_user_id uuid := (select auth.uid());
begin
  if v_user_id is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if p_store_id is null or not private.has_store_permission(p_store_id,'orders.read') then
    raise exception 'You do not have access to this store delivery queue' using errcode='42501';
  end if;
  return query
  select so.id,so.order_number,so.status,so.payment_status,so.billing_status,so.grand_total_paise,
         so.created_at,so.delivery_address_snapshot,so.customer_note,so.delivery_assignee_user_id,p.full_name,p.phone
  from public.store_orders so left join public.profiles p on p.id=so.delivery_assignee_user_id
  where so.store_id=p_store_id and so.status in ('ready_for_dispatch','out_for_delivery')
  order by case when so.status='out_for_delivery' then 0 else 1 end,so.created_at asc;
end;
$function$;

create or replace function public.get_lokli_delivery_team(p_store_id uuid)
returns table (user_id uuid,full_name text,phone text,role text)
language plpgsql security definer set search_path=''
as $function$
declare v_user_id uuid := (select auth.uid());
begin
  if v_user_id is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if p_store_id is null or not private.has_store_permission(p_store_id,'orders.manage') then
    raise exception 'You do not have permission to manage delivery assignments' using errcode='42501';
  end if;
  return query
  select sm.user_id,coalesce(p.full_name,'Store team member'),p.phone,sm.role
  from public.store_memberships sm left join public.profiles p on p.id=sm.user_id
  where sm.store_id=p_store_id and sm.status='active' and sm.role<>'viewer'
  order by case sm.role when 'owner' then 1 when 'admin' then 2 when 'manager' then 3 when 'cashier' then 4 else 5 end,
           coalesce(p.full_name,'');
end;
$function$;

create or replace function public.assign_lokli_order_delivery(p_store_order_id uuid,p_assignee_user_id uuid,p_note text default null)
returns jsonb
language plpgsql security definer set search_path=''
as $function$
declare v_user_id uuid := (select auth.uid()); v_order public.store_orders%rowtype; v_assignee_name text;
begin
  if v_user_id is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if p_store_order_id is null or p_assignee_user_id is null then raise exception 'Order and delivery team member are required' using errcode='22023'; end if;
  if p_note is not null and length(btrim(p_note))>300 then raise exception 'Delivery note must be 300 characters or fewer' using errcode='22023'; end if;
  select * into v_order from public.store_orders where id=p_store_order_id for update;
  if not found then raise exception 'Order not found' using errcode='P0002'; end if;
  if not private.has_store_permission(v_order.store_id,'orders.manage') then raise exception 'You do not have permission to assign this delivery' using errcode='42501'; end if;
  if v_order.status<>'ready_for_dispatch' or v_order.billing_status<>'billed' then
    raise exception 'Only billed orders marked ready for dispatch can be assigned' using errcode='23514';
  end if;
  select p.full_name into v_assignee_name
  from public.store_memberships sm left join public.profiles p on p.id=sm.user_id
  where sm.store_id=v_order.store_id and sm.user_id=p_assignee_user_id and sm.status='active' and sm.role<>'viewer';
  if not found then raise exception 'Select an active delivery team member from this store' using errcode='23514'; end if;
  update public.store_orders set delivery_assignee_user_id=p_assignee_user_id,delivery_assigned_at=now(),updated_at=now() where id=v_order.id;
  insert into public.store_order_events(store_order_id,store_id,event_type,previous_status,new_status,note,metadata,created_by)
  values(v_order.id,v_order.store_id,'delivery_assigned',v_order.status,v_order.status,nullif(btrim(p_note),''),
    jsonb_build_object('assignee_user_id',p_assignee_user_id,'assignee_name',coalesce(v_assignee_name,'Store team member')),v_user_id);
  return jsonb_build_object('store_order_id',v_order.id,'assignee_user_id',p_assignee_user_id,'assignee_name',coalesce(v_assignee_name,'Store team member'));
end;
$function$;

revoke all on function public.get_lokli_delivery_queue(uuid) from public,anon;
revoke all on function public.get_lokli_delivery_team(uuid) from public,anon;
revoke all on function public.assign_lokli_order_delivery(uuid,uuid,text) from public,anon;
grant execute on function public.get_lokli_delivery_queue(uuid) to authenticated;
grant execute on function public.get_lokli_delivery_team(uuid) to authenticated;
grant execute on function public.assign_lokli_order_delivery(uuid,uuid,text) to authenticated;
