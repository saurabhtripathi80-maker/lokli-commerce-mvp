alter table public.store_order_events
  drop constraint if exists store_order_events_event_type_check;

alter table public.store_order_events
  add constraint store_order_events_event_type_check
  check (event_type = any (array[
    'accepted','rejected','preparing','ready_for_dispatch','out_for_delivery','delivered','cancelled',
    'availability_checked','delivery_assigned','substitution_proposed','substitution_rejected','substitution_accepted',
    'delivery_batch_created','delivery_batch_dispatched','delivery_batch_delivered','delivery_batch_cancelled',
    'delivery_batch_failed'
  ]::text[]));

create or replace function public.fail_lokli_order_delivery_batch(
  p_batch_id uuid,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user uuid := (select auth.uid());
  v_batch public.store_order_delivery_batches%rowtype;
  v_order public.store_orders%rowtype;
  v_reason text := nullif(pg_catalog.btrim(p_reason),'');
begin
  if v_user is null then
    raise exception 'Authentication required' using errcode='42501';
  end if;
  if p_batch_id is null or v_reason is null or pg_catalog.char_length(v_reason)>500 then
    raise exception 'A delivery batch and a reason of up to 500 characters are required' using errcode='22023';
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

  if v_batch.delivery_assignee_user_id is distinct from v_user
     and not private.has_store_permission(v_order.store_id,'orders.manage') then
    raise exception 'Only the assigned delivery member or store manager can report a failed delivery attempt' using errcode='42501';
  end if;

  if v_batch.status <> 'out_for_delivery' then
    raise exception 'Only a batch currently out for delivery can be marked as failed' using errcode='23514';
  end if;

  if exists (
    select 1 from public.store_order_delivery_batch_verifications v
    where v.batch_id=v_batch.id and v.verified_at is not null
  ) or exists (
    select 1 from public.store_order_delivery_batch_items bi
    where bi.batch_id=v_batch.id and bi.delivered_quantity>0
  ) then
    raise exception 'A verified or partially delivered batch cannot be marked as failed' using errcode='23514';
  end if;

  update public.store_order_delivery_batch_items
  set status='failed',updated_at=pg_catalog.now()
  where batch_id=v_batch.id and delivered_quantity=0;

  update public.store_order_delivery_batches
  set status='cancelled',updated_at=pg_catalog.now()
  where id=v_batch.id;

  insert into public.store_order_events(
    store_order_id,store_id,event_type,previous_status,new_status,note,metadata,created_by
  ) values (
    v_order.id,v_order.store_id,'delivery_batch_failed',v_order.status,v_order.status,v_reason,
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
    'delivery_attempt_failed',true,
    'reallocation_allowed',true
  );
end;
$function$;

revoke all on function public.fail_lokli_order_delivery_batch(uuid,text) from public,anon;
grant execute on function public.fail_lokli_order_delivery_batch(uuid,text) to authenticated;
