create or replace function public.get_lokli_delivery_queue(p_store_id uuid)
returns table (
  store_order_id uuid,order_number text,status text,payment_status text,billing_status text,
  grand_total_paise bigint,created_at timestamptz,delivery_address_snapshot jsonb,customer_note text,
  delivery_assignee_user_id uuid,delivery_assignee_name text,delivery_assignee_phone text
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
    and (private.has_store_permission(p_store_id,'orders.manage') or so.delivery_assignee_user_id=v_user_id)
  order by case when so.status='out_for_delivery' then 0 else 1 end,so.created_at asc;
end;
$function$;

create or replace function public.complete_lokli_delivery(p_store_order_id uuid,p_note text default null)
returns jsonb
language plpgsql security definer set search_path=''
as $function$
declare v_user_id uuid := (select auth.uid()); v_order public.store_orders%rowtype;
begin
  if v_user_id is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if p_store_order_id is null then raise exception 'Order is required' using errcode='22023'; end if;
  if p_note is not null and length(btrim(p_note))>300 then raise exception 'Delivery confirmation note must be 300 characters or fewer' using errcode='22023'; end if;
  select * into v_order from public.store_orders where id=p_store_order_id for update;
  if not found then raise exception 'Order not found' using errcode='P0002'; end if;
  if v_order.delivery_assignee_user_id is distinct from v_user_id
     and not private.has_store_permission(v_order.store_id,'orders.manage') then
    raise exception 'Only the assigned delivery member or store manager can complete this delivery' using errcode='42501';
  end if;
  if v_order.status<>'out_for_delivery' or v_order.billing_status<>'billed' then
    raise exception 'Only billed orders already out for delivery can be completed' using errcode='23514';
  end if;
  update public.store_orders set status='delivered',delivered_at=now(),updated_at=now() where id=v_order.id;
  update public.store_order_items set fulfilment_status=case when reserved_quantity>0 then 'fulfilled' else fulfilment_status end
    where store_order_id=v_order.id and store_id=v_order.store_id;
  insert into public.store_order_events(store_order_id,store_id,event_type,previous_status,new_status,note,metadata,created_by)
  values(v_order.id,v_order.store_id,'delivered',v_order.status,'delivered',nullif(btrim(p_note),''),
    jsonb_build_object('delivery_assignee_user_id',v_order.delivery_assignee_user_id,'completion_channel','delivery_workspace'),v_user_id);
  return jsonb_build_object('store_order_id',v_order.id,'status','delivered','delivered_at',now());
end;
$function$;
revoke all on function public.complete_lokli_delivery(uuid,text) from public,anon;
grant execute on function public.complete_lokli_delivery(uuid,text) to authenticated;
