-- Ensure batch-based order completion emits the canonical delivery event.
-- The existing event trigger consumes reserved inventory only for event_type='delivered'.
begin;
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
  if p_batch_id is null or p_otp is null or p_otp !~ '^[0-9]{6}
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

  -- The inventory-consumption trigger listens for the order-level 'delivered'
  -- event. Batch-only events do not consume reservations. Emit it exactly once,
  -- only when every accepted quantity has been verified and the order closes.
  if v_all_delivered then
    insert into public.store_order_events(
      store_order_id,store_id,event_type,previous_status,new_status,note,metadata,created_by
    ) values(
      v_order.id,v_order.store_id,'delivered',v_order.status,'delivered',
      coalesce(nullif(pg_catalog.btrim(p_note),''),nullif(pg_catalog.btrim(p_recipient_name),'')),
      pg_catalog.jsonb_build_object(
        'completion_channel','verified_delivery_batches',
        'batch_id',v_batch.id,
        'batch_number',v_batch.batch_number,
        'otp_verified',true,
        'proof_attached',p_proof_storage_path is not null
      ),
      v_user
    );
  end if;
  return pg_catalog.jsonb_build_object('batch_id',v_batch.id,'batch_status','delivered',
    'store_order_id',v_order.id,'order_status',v_order_status,'order_fully_delivered',v_all_delivered,
    'delivered_at',pg_catalog.now());
end;
$function$
;
revoke all on function public.complete_lokli_delivery_batch_verified(uuid,text,text,text,text) from public,anon;
grant execute on function public.complete_lokli_delivery_batch_verified(uuid,text,text,text,text) to authenticated;
commit;
 then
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

  -- The inventory-consumption trigger listens for the order-level 'delivered'
  -- event. Batch-only events do not consume reservations. Emit it exactly once,
  -- only when every accepted quantity has been verified and the order closes.
  if v_all_delivered then
    insert into public.store_order_events(
      store_order_id,store_id,event_type,previous_status,new_status,note,metadata,created_by
    ) values(
      v_order.id,v_order.store_id,'delivered',v_order.status,'delivered',
      coalesce(nullif(pg_catalog.btrim(p_note),''),nullif(pg_catalog.btrim(p_recipient_name),'')),
      pg_catalog.jsonb_build_object(
        'completion_channel','verified_delivery_batches',
        'batch_id',v_batch.id,
        'batch_number',v_batch.batch_number,
        'otp_verified',true,
        'proof_attached',p_proof_storage_path is not null
      ),
      v_user
    );
  end if;
  return pg_catalog.jsonb_build_object('batch_id',v_batch.id,'batch_status','delivered',
    'store_order_id',v_order.id,'order_status',v_order_status,'order_fully_delivered',v_all_delivered,
    'delivered_at',pg_catalog.now());
end;
$function$
;
revoke all on function public.complete_lokli_delivery_batch_verified(uuid,text,text,text,text) from public,anon;
grant execute on function public.complete_lokli_delivery_batch_verified(uuid,text,text,text,text) to authenticated;
commit;
