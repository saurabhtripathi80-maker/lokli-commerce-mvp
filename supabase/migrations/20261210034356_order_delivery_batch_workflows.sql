CREATE OR REPLACE FUNCTION public.create_lokli_order_delivery_batch(p_store_order_id uuid, p_assignee_user_id uuid, p_items jsonb, p_note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user uuid := (select auth.uid());
  v_order public.store_orders%rowtype;
  v_item public.store_order_items%rowtype;
  v_line jsonb;
  v_item_id uuid;
  v_qty numeric(14,3);
  v_allocated numeric(14,3);
  v_batch_id uuid;
  v_batch_number integer;
  v_assignee_name text;
  v_count integer;
begin
  if v_user is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if p_store_order_id is null or p_assignee_user_id is null then
    raise exception 'Order and delivery team member are required' using errcode='22023';
  end if;
  if p_items is null or pg_catalog.jsonb_typeof(p_items) <> 'array'
     or pg_catalog.jsonb_array_length(p_items) < 1
     or pg_catalog.jsonb_array_length(p_items) > 50 then
    raise exception 'Select between 1 and 50 order lines for this delivery batch' using errcode='22023';
  end if;
  if p_note is not null and pg_catalog.length(pg_catalog.btrim(p_note)) > 500 then
    raise exception 'Batch note must be 500 characters or fewer' using errcode='22023';
  end if;
  select * into v_order from public.store_orders
  where id=p_store_order_id for update;
  if not found then raise exception 'Store order not found' using errcode='P0002'; end if;
  if not private.has_store_permission(v_order.store_id,'orders.manage') then
    raise exception 'Order management permission required' using errcode='42501';
  end if;
  if v_order.status not in ('ready_for_dispatch','out_for_delivery')
     or v_order.billing_status <> 'billed' then
    raise exception 'Only fully billed orders ready for dispatch can be split into delivery batches' using errcode='23514';
  end if;
  select p.full_name into v_assignee_name
  from public.store_memberships sm
  left join public.profiles p on p.id=sm.user_id
  where sm.store_id=v_order.store_id and sm.user_id=p_assignee_user_id
    and sm.status='active' and sm.role <> 'viewer';
  if not found then
    raise exception 'Select an active delivery team member from this store' using errcode='23514';
  end if;

  select pg_catalog.count(*), pg_catalog.count(distinct e.value->>'store_order_item_id')
    into v_count, v_allocated
  from pg_catalog.jsonb_array_elements(p_items) e(value);
  if v_count <> v_allocated then
    raise exception 'An order line can appear only once in a delivery batch' using errcode='22023';
  end if;

  v_batch_number := coalesce((
    select pg_catalog.max(b.batch_number)+1
    from public.store_order_delivery_batches b
    where b.store_order_id=v_order.id
  ),1);
  insert into public.store_order_delivery_batches(
    store_order_id,store_id,batch_number,status,delivery_assignee_user_id,note,created_by
  ) values (
    v_order.id,v_order.store_id,v_batch_number,'staged',p_assignee_user_id,
    nullif(pg_catalog.btrim(p_note),''),v_user
  ) returning id into v_batch_id;

  for v_line in select e.value from pg_catalog.jsonb_array_elements(p_items) e(value)
  loop
    begin
      v_item_id := (v_line->>'store_order_item_id')::uuid;
      v_qty := (v_line->>'quantity')::numeric;
    exception when others then
      raise exception 'Each batch line needs a valid order item id and numeric quantity' using errcode='22023';
    end;
    if v_item_id is null or v_qty is null or v_qty <= 0 or v_qty > 9999999999999.999 then
      raise exception 'Batch quantity must be positive' using errcode='22023';
    end if;
    select * into v_item from public.store_order_items
    where id=v_item_id and store_order_id=v_order.id and store_id=v_order.store_id
    for update;
    if not found then raise exception 'An order line does not belong to this store order' using errcode='42501'; end if;
    if v_item.accepted_quantity <= 0 or v_item.fulfilment_status <> 'billed' then
      raise exception 'Only accepted and billed order quantities can be dispatched' using errcode='23514';
    end if;
    select coalesce(pg_catalog.sum(bi.quantity),0) into v_allocated
    from public.store_order_delivery_batch_items bi
    join public.store_order_delivery_batches b on b.id=bi.batch_id
    where bi.store_order_item_id=v_item.id and b.status <> 'cancelled';
    if v_allocated + v_qty > v_item.accepted_quantity then
      raise exception 'Delivery batch quantity exceeds the remaining accepted quantity for %',v_item.product_title_snapshot using errcode='23514';
    end if;
    insert into public.store_order_delivery_batch_items(
      batch_id,store_order_id,store_id,store_order_item_id,quantity
    ) values(v_batch_id,v_order.id,v_order.store_id,v_item.id,v_qty);
  end loop;

  insert into public.store_order_events(
    store_order_id,store_id,event_type,previous_status,new_status,note,metadata,created_by
  ) values(
    v_order.id,v_order.store_id,'delivery_batch_created',v_order.status,v_order.status,
    nullif(pg_catalog.btrim(p_note),''),
    pg_catalog.jsonb_build_object('batch_id',v_batch_id,'batch_number',v_batch_number,
      'assignee_user_id',p_assignee_user_id,'assignee_name',coalesce(v_assignee_name,'Store team member')),
    v_user
  );
  return pg_catalog.jsonb_build_object(
    'batch_id',v_batch_id,'batch_number',v_batch_number,'status','staged',
    'store_order_id',v_order.id,'assignee_user_id',p_assignee_user_id,
    'assignee_name',coalesce(v_assignee_name,'Store team member')
  );
end;
$function$
;

CREATE OR REPLACE FUNCTION public.dispatch_lokli_order_delivery_batch(p_batch_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user uuid := (select auth.uid());
  v_batch public.store_order_delivery_batches%rowtype;
  v_order public.store_orders%rowtype;
begin
  if v_user is null then raise exception 'Authentication required' using errcode='42501'; end if;
  select * into v_batch from public.store_order_delivery_batches where id=p_batch_id for update;
  if not found then raise exception 'Delivery batch not found' using errcode='P0002'; end if;
  select * into v_order from public.store_orders
  where id=v_batch.store_order_id and store_id=v_batch.store_id for update;
  if not found then raise exception 'Store order not found' using errcode='P0002'; end if;
  if v_batch.delivery_assignee_user_id is distinct from v_user
     and not private.has_store_permission(v_order.store_id,'orders.manage') then
    raise exception 'Only the assigned delivery member or store manager can dispatch this batch' using errcode='42501';
  end if;
  if v_batch.status <> 'staged' then raise exception 'Only a staged delivery batch can be dispatched' using errcode='23514'; end if;
  if v_order.billing_status <> 'billed' or v_order.status not in ('ready_for_dispatch','out_for_delivery') then
    raise exception 'Only billed orders ready for dispatch can be dispatched' using errcode='23514';
  end if;
  if not exists(select 1 from public.store_order_delivery_batch_items bi where bi.batch_id=v_batch.id) then
    raise exception 'An empty delivery batch cannot be dispatched' using errcode='23514';
  end if;
  update public.store_order_delivery_batches
  set status='out_for_delivery',dispatched_at=pg_catalog.now(),updated_at=pg_catalog.now()
  where id=v_batch.id;
  if v_order.status='ready_for_dispatch' then
    update public.store_orders set status='out_for_delivery',updated_at=pg_catalog.now()
    where id=v_order.id;
  end if;
  insert into public.store_order_events(
    store_order_id,store_id,event_type,previous_status,new_status,note,metadata,created_by
  ) values(
    v_order.id,v_order.store_id,'delivery_batch_dispatched',v_order.status,
    case when v_order.status='ready_for_dispatch' then 'out_for_delivery' else v_order.status end,
    v_batch.note,pg_catalog.jsonb_build_object('batch_id',v_batch.id,'batch_number',v_batch.batch_number,
      'assignee_user_id',v_batch.delivery_assignee_user_id),v_user
  );
  return pg_catalog.jsonb_build_object('batch_id',v_batch.id,'status','out_for_delivery',
    'dispatched_at',pg_catalog.now(),'store_order_id',v_order.id);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.issue_lokli_delivery_batch_otp(p_batch_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user uuid := (select auth.uid());
  v_batch public.store_order_delivery_batches%rowtype;
  v_code text;
  v_salt bytea;
  v_existing public.store_order_delivery_batch_verifications%rowtype;
begin
  if v_user is null then raise exception 'Authentication required' using errcode='42501'; end if;
  select * into v_batch from public.store_order_delivery_batches where id=p_batch_id for update;
  if not found then raise exception 'Delivery batch not found' using errcode='P0002'; end if;
  if not exists(select 1 from public.store_orders so
    where so.id=v_batch.store_order_id and so.store_id=v_batch.store_id
      and so.customer_id=v_user) then
    raise exception 'Delivery batch not found' using errcode='P0002';
  end if;
  if v_batch.status <> 'out_for_delivery' then
    raise exception 'Delivery code is available only while this batch is out for delivery' using errcode='23514';
  end if;
  select * into v_existing from public.store_order_delivery_batch_verifications
  where batch_id=v_batch.id for update;
  if found and v_existing.verified_at is not null then
    raise exception 'This delivery batch has already been verified' using errcode='23514';
  end if;
  if found and v_existing.updated_at > pg_catalog.now()-interval '60 seconds' then
    raise exception 'Please wait one minute before generating another delivery code' using errcode='42501';
  end if;
  v_code:=pg_catalog.lpad((('x'||pg_catalog.substr(pg_catalog.encode(extensions.gen_random_bytes(4),'hex'),1,8))::bit(32)::bigint % 1000000)::text,6,'0');
  v_salt:=extensions.gen_random_bytes(16);
  insert into public.store_order_delivery_batch_verifications(
    batch_id,store_order_id,store_id,customer_id,otp_salt,otp_hash,otp_expires_at,otp_attempt_count,updated_at
  ) values(
    v_batch.id,v_batch.store_order_id,v_batch.store_id,v_user,v_salt,
    extensions.digest(v_salt||pg_catalog.convert_to(v_code,'UTF8'),'sha256'),
    pg_catalog.now()+interval '30 minutes',0,pg_catalog.now()
  )
  on conflict(batch_id) do update set
    otp_salt=excluded.otp_salt,otp_hash=excluded.otp_hash,otp_expires_at=excluded.otp_expires_at,
    otp_attempt_count=0,verified_at=null,verified_by=null,proof_storage_path=null,
    recipient_name=null,delivery_note=null,updated_at=pg_catalog.now()
  where public.store_order_delivery_batch_verifications.verified_at is null;
  return pg_catalog.jsonb_build_object('batch_id',v_batch.id,'code',v_code,
    'expires_at',pg_catalog.now()+interval '30 minutes');
end;
$function$
;

CREATE OR REPLACE FUNCTION public.complete_lokli_delivery_batch_verified(p_batch_id uuid, p_otp text, p_proof_storage_path text DEFAULT NULL::text, p_recipient_name text DEFAULT NULL::text, p_note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user uuid := (select auth.uid());
  v_batch public.store_order_delivery_batches%rowtype;
  v_order public.store_orders%rowtype;
  v_verification public.store_order_delivery_batch_verifications%rowtype;
  v_order_status text;
  v_all_delivered boolean;
begin
  if v_user is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if p_batch_id is null or p_otp !~ '^[0-9]{6}$' then
    raise exception 'A valid six-digit delivery code is required' using errcode='22023';
  end if;
  if p_recipient_name is not null and pg_catalog.length(pg_catalog.btrim(p_recipient_name))>120 then
    raise exception 'Recipient name must be 120 characters or fewer' using errcode='22023';
  end if;
  if p_note is not null and pg_catalog.length(pg_catalog.btrim(p_note))>500 then
    raise exception 'Delivery note must be 500 characters or fewer' using errcode='22023';
  end if;
  select * into v_batch from public.store_order_delivery_batches where id=p_batch_id for update;
  if not found then raise exception 'Delivery batch not found' using errcode='P0002'; end if;
  select * into v_order from public.store_orders
  where id=v_batch.store_order_id and store_id=v_batch.store_id for update;
  if not found then raise exception 'Store order not found' using errcode='P0002'; end if;
  if v_batch.delivery_assignee_user_id is distinct from v_user
     and not private.has_store_permission(v_order.store_id,'orders.manage') then
    raise exception 'Only the assigned delivery member or store manager can complete this batch' using errcode='42501';
  end if;
  if v_batch.status <> 'out_for_delivery' or v_order.billing_status <> 'billed' then
    raise exception 'Only a billed batch out for delivery can be completed' using errcode='23514';
  end if;
  select * into v_verification from public.store_order_delivery_batch_verifications
  where batch_id=v_batch.id for update;
  if not found then raise exception 'Customer delivery code has not been generated' using errcode='23514'; end if;
  if v_verification.verified_at is not null then raise exception 'Delivery code has already been used' using errcode='23514'; end if;
  if v_verification.otp_expires_at < pg_catalog.now() then raise exception 'Delivery code has expired; ask the customer to generate a new code' using errcode='23514'; end if;
  if v_verification.otp_attempt_count >= 5 then raise exception 'Too many incorrect attempts; ask the customer to generate a new code' using errcode='42501'; end if;
  if v_verification.otp_hash <> extensions.digest(v_verification.otp_salt||pg_catalog.convert_to(p_otp,'UTF8'),'sha256') then
    update public.store_order_delivery_batch_verifications
    set otp_attempt_count=otp_attempt_count+1,updated_at=pg_catalog.now()
    where id=v_verification.id;
    return pg_catalog.jsonb_build_object('error','Incorrect delivery code',
      'attempts_remaining',greatest(0,4-v_verification.otp_attempt_count));
  end if;
  if p_proof_storage_path is not null then
    if p_proof_storage_path not like v_order.store_id::text||'/'||v_order.id::text||'/'||v_batch.id::text||'/%' then
      raise exception 'Proof file path must be inside this store, order and batch folder' using errcode='22023';
    end if;
    if not exists(select 1 from storage.objects where bucket_id='delivery-proofs' and name=p_proof_storage_path) then
      raise exception 'Uploaded proof photo was not found' using errcode='22023';
    end if;
  end if;
  update public.store_order_delivery_batch_verifications
  set verified_at=pg_catalog.now(),verified_by=v_user,proof_storage_path=p_proof_storage_path,
      recipient_name=nullif(pg_catalog.btrim(p_recipient_name),''),delivery_note=nullif(pg_catalog.btrim(p_note),''),
      updated_at=pg_catalog.now()
  where id=v_verification.id;
  update public.store_order_delivery_batch_items
  set status='delivered',delivered_quantity=quantity,updated_at=pg_catalog.now()
  where batch_id=v_batch.id;
  update public.store_order_delivery_batches
  set status='delivered',delivered_at=pg_catalog.now(),updated_at=pg_catalog.now()
  where id=v_batch.id;
  update public.store_order_items oi
  set fulfilment_status='fulfilled'
  where oi.store_order_id=v_order.id and oi.store_id=v_order.store_id
    and oi.accepted_quantity > 0 and oi.fulfilment_status='billed'
    and coalesce((
      select pg_catalog.sum(bi.delivered_quantity)
      from public.store_order_delivery_batch_items bi
      join public.store_order_delivery_batches b on b.id=bi.batch_id
      where bi.store_order_item_id=oi.id and b.status='delivered'
    ),0) >= oi.accepted_quantity;
  select not exists(
    select 1 from public.store_order_items oi
    where oi.store_order_id=v_order.id and oi.store_id=v_order.store_id
      and oi.accepted_quantity > 0 and oi.fulfilment_status <> 'fulfilled'
  ) and coalesce((
    select pg_catalog.sum(oi.unavailable_quantity)
    from public.store_order_items oi
    where oi.store_order_id=v_order.id and oi.store_id=v_order.store_id
  ),0)=0 into v_all_delivered;
  if v_all_delivered then
    update public.store_orders set status='delivered',delivered_at=pg_catalog.now(),updated_at=pg_catalog.now()
    where id=v_order.id;
    v_order_status:='delivered';
  else
    v_order_status:=v_order.status;
  end if;
  insert into public.store_order_events(
    store_order_id,store_id,event_type,previous_status,new_status,note,metadata,created_by
  ) values(
    v_order.id,v_order.store_id,'delivery_batch_delivered',v_order.status,v_order_status,
    coalesce(nullif(pg_catalog.btrim(p_note),''),nullif(pg_catalog.btrim(p_recipient_name),'')),
    pg_catalog.jsonb_build_object('batch_id',v_batch.id,'batch_number',v_batch.batch_number,
      'otp_verified',true,'proof_attached',p_proof_storage_path is not null,
      'recipient_name',nullif(pg_catalog.btrim(p_recipient_name),''),'order_fully_delivered',v_all_delivered),
    v_user
  );
  return pg_catalog.jsonb_build_object('batch_id',v_batch.id,'batch_status','delivered',
    'store_order_id',v_order.id,'order_status',v_order_status,'order_fully_delivered',v_all_delivered,
    'delivered_at',pg_catalog.now());
end;
$function$
;


revoke all on function public.create_lokli_order_delivery_batch(uuid,uuid,jsonb,text) from public,anon;
revoke all on function public.dispatch_lokli_order_delivery_batch(uuid) from public,anon;
revoke all on function public.issue_lokli_delivery_batch_otp(uuid) from public,anon;
revoke all on function public.complete_lokli_delivery_batch_verified(uuid,text,text,text,text) from public,anon;
grant execute on function public.create_lokli_order_delivery_batch(uuid,uuid,jsonb,text) to authenticated;
grant execute on function public.dispatch_lokli_order_delivery_batch(uuid) to authenticated;
grant execute on function public.issue_lokli_delivery_batch_otp(uuid) to authenticated;
grant execute on function public.complete_lokli_delivery_batch_verified(uuid,text,text,text,text) to authenticated;
