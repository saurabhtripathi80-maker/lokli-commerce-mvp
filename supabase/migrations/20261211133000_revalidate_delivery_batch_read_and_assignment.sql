-- Revalidate current store and organization membership for delivery batch reads
-- and delivery assignment targets. Historical assignment rows must not preserve
-- access after a team member is suspended or removed.
CREATE OR REPLACE FUNCTION public.get_lokli_order_delivery_batches(p_store_order_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user uuid := (select auth.uid());
  v_order public.store_orders%rowtype;
  v_result jsonb;
begin
  if v_user is null then raise exception 'Authentication required' using errcode='42501'; end if;
  select * into v_order from public.store_orders where id=p_store_order_id for share;
  if not found then raise exception 'Store order not found' using errcode='P0002'; end if;
  if not private.has_store_permission(v_order.store_id,'orders.manage')
     and not exists(
       select 1
       from public.store_order_delivery_batches b
       join public.store_memberships sm
         on sm.store_id=b.store_id and sm.user_id=b.delivery_assignee_user_id
       join public.organization_memberships om
         on om.organization_id=sm.organization_id and om.user_id=sm.user_id
       join public.stores s
         on s.id=b.store_id and s.organization_id=sm.organization_id
       join public.organizations o
         on o.id=s.organization_id and o.organization_type='retailer'
       where b.store_order_id=v_order.id and b.store_id=v_order.store_id
         and b.delivery_assignee_user_id=v_user
         and sm.status='active' and sm.role <> 'viewer' and om.status='active'
         and s.status <> 'suspended' and o.status <> 'suspended'
     ) then
    raise exception 'Delivery batch access denied' using errcode='42501';
  end if;
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id',b.id,'store_order_id',b.store_order_id,'batch_number',b.batch_number,
      'status',b.status,'delivery_assignee_user_id',b.delivery_assignee_user_id,
      'assignee_name',coalesce(p.full_name,'Store team member'),
      'assignee_phone',p.phone,'note',b.note,'dispatched_at',b.dispatched_at,
      'delivered_at',b.delivered_at,'created_at',b.created_at,
      'items',coalesce((
        select jsonb_agg(jsonb_build_object(
          'id',bi.id,'store_order_item_id',bi.store_order_item_id,
          'product_title',oi.product_title_snapshot,'sku_code',oi.sku_code_snapshot,
          'quantity_unit',oi.quantity_unit_snapshot,'quantity',bi.quantity,
          'delivered_quantity',bi.delivered_quantity,'status',bi.status
        ) order by oi.product_title_snapshot)
        from public.store_order_delivery_batch_items bi
        join public.store_order_items oi on oi.id=bi.store_order_item_id
          and oi.store_order_id=bi.store_order_id and oi.store_id=bi.store_id
        where bi.batch_id=b.id
      ),'[]'::jsonb)
    ) order by b.batch_number
  ),'[]'::jsonb) into v_result
  from public.store_order_delivery_batches b
  left join public.profiles p on p.id=b.delivery_assignee_user_id
  where b.store_order_id=v_order.id and b.store_id=v_order.store_id;
  return v_result;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.assign_lokli_order_delivery(p_store_order_id uuid, p_assignee_user_id uuid, p_note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user_id uuid := (select auth.uid());
  v_order public.store_orders%rowtype;
  v_assignee_name text;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_store_order_id is null or p_assignee_user_id is null then
    raise exception 'Order and delivery team member are required' using errcode = '22023';
  end if;
  if p_note is not null and length(btrim(p_note)) > 300 then
    raise exception 'Delivery note must be 300 characters or fewer' using errcode = '22023';
  end if;
  select * into v_order from public.store_orders where id=p_store_order_id for update;
  if not found then raise exception 'Order not found' using errcode = 'P0002'; end if;
  if not private.has_store_permission(v_order.store_id, 'orders.manage') then
    raise exception 'You do not have permission to assign this delivery' using errcode = '42501';
  end if;
  if v_order.status <> 'ready_for_dispatch' or v_order.billing_status <> 'billed' then
    raise exception 'Only billed orders marked ready for dispatch can be assigned' using errcode = '23514';
  end if;
  select p.full_name into v_assignee_name
  from public.store_memberships sm
  join public.organization_memberships om
    on om.organization_id=sm.organization_id and om.user_id=sm.user_id
  join public.stores s
    on s.id=sm.store_id and s.organization_id=sm.organization_id
  join public.organizations o
    on o.id=s.organization_id and o.organization_type='retailer'
  left join public.profiles p on p.id=sm.user_id
  where sm.store_id=v_order.store_id and sm.user_id=p_assignee_user_id
    and sm.status='active' and sm.role <> 'viewer' and om.status='active'
    and s.status <> 'suspended' and o.status <> 'suspended';
  if not found then
    raise exception 'Select an active delivery team member from this store' using errcode = '23514';
  end if;
  update public.store_orders
  set delivery_assignee_user_id=p_assignee_user_id, delivery_assigned_at=now(), updated_at=now()
  where id=v_order.id;
  insert into public.store_order_events(
    store_order_id, store_id, event_type, previous_status, new_status, note, metadata, created_by
  ) values (
    v_order.id, v_order.store_id, 'delivery_assigned', v_order.status, v_order.status,
    nullif(btrim(p_note), ''),
    jsonb_build_object('assignee_user_id', p_assignee_user_id, 'assignee_name', coalesce(v_assignee_name,'Store team member')),
    v_user_id
  );
  return jsonb_build_object('store_order_id',v_order.id,'assignee_user_id',p_assignee_user_id,'assignee_name',coalesce(v_assignee_name,'Store team member'));
end;
$function$
;
