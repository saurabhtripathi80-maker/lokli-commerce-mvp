create or replace function public.cancel_lokli_order_delivery_batch(p_batch_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user uuid := (select auth.uid());
  v_batch public.store_order_delivery_batches%rowtype;
  v_order public.store_orders%rowtype;
begin
  if v_user is null then
    raise exception 'Authentication required' using errcode='42501';
  end if;
  if p_batch_id is null then
    raise exception 'Delivery batch is required' using errcode='22023';
  end if;

  select * into v_batch
  from public.store_order_delivery_batches
  where id=p_batch_id
  for update;
  if not found then
    raise exception 'Delivery batch not found' using errcode='P0002';
  end if;

  select * into v_order
  from public.store_orders
  where id=v_batch.store_order_id and store_id=v_batch.store_id
  for update;
  if not found then
    raise exception 'Store order not found' using errcode='P0002';
  end if;

  if not private.has_store_permission(v_order.store_id,'orders.manage') then
    raise exception 'Order management permission required to cancel a delivery batch' using errcode='42501';
  end if;

  if v_batch.status <> 'staged' then
    raise exception 'Only a staged batch can be cancelled; dispatched batches must follow the delivery exception workflow' using errcode='23514';
  end if;

  update public.store_order_delivery_batches
  set status='cancelled', updated_at=pg_catalog.now()
  where id=v_batch.id;

  insert into public.store_order_events(
    store_order_id,store_id,event_type,previous_status,new_status,note,metadata,created_by
  ) values(
    v_order.id,v_order.store_id,'delivery_batch_cancelled',v_order.status,v_order.status,
    'Staged delivery batch cancelled; its quantities are available for reallocation.',
    pg_catalog.jsonb_build_object(
      'batch_id',v_batch.id,
      'batch_number',v_batch.batch_number,
      'reallocation_allowed',true
    ),
    v_user
  );

  return pg_catalog.jsonb_build_object(
    'batch_id',v_batch.id,
    'status','cancelled',
    'store_order_id',v_order.id,
    'reallocation_allowed',true
  );
end;
$function$;

revoke all on function public.cancel_lokli_order_delivery_batch(uuid) from public,anon;
grant execute on function public.cancel_lokli_order_delivery_batch(uuid) to authenticated;
