-- An assignee must remain an active, non-viewer member of the order's store
-- at completion time. Revoked/deactivated team members must not retain delivery authority.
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
  if p_batch_id is null or p_otp is null or p_otp !~ '^[0-9]{6}$' then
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
  if v_batch.delivery_assignee_user_id = v_user then
    if not exists (
      select 1 from public.store_memberships sm
      where sm.store_id = v_order.store_id
        and sm.user_id = v_user
        and sm.status = 'active'
        and sm.role <> 'viewer'
    ) then
      raise exception 'An active delivery team membership is required to complete this batch' using errcode='42501';
    end if;
  elsif not private.has_store_permission(v_order.store_id,'orders.manage') then
    raise exception 'Only the assigned active delivery member or store manager can complete this batch' using errcode='42501';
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

CREATE OR REPLACE FUNCTION public.complete_lokli_delivery_verified(p_store_order_id uuid, p_otp text, p_proof_storage_path text DEFAULT NULL::text, p_recipient_name text DEFAULT NULL::text, p_note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_user uuid:=(select auth.uid()); v_order public.store_orders%rowtype; v_verification public.store_order_delivery_verifications%rowtype;
begin
 if v_user is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if p_store_order_id is null or p_otp !~ '^[0-9]{6}$' then raise exception 'A valid six-digit delivery code is required' using errcode='22023'; end if;
 if p_recipient_name is not null and length(btrim(p_recipient_name))>120 then raise exception 'Recipient name must be 120 characters or fewer' using errcode='22023'; end if;
 if p_note is not null and length(btrim(p_note))>300 then raise exception 'Delivery note must be 300 characters or fewer' using errcode='22023'; end if;
 select * into v_order from public.store_orders where id=p_store_order_id for update;
 if not found then raise exception 'Order not found' using errcode='P0002'; end if;
 if v_order.delivery_assignee_user_id = v_user then
  if not exists(select 1 from public.store_memberships sm
    where sm.store_id=v_order.store_id and sm.user_id=v_user
      and sm.status='active' and sm.role<>'viewer') then
   raise exception 'An active delivery team membership is required to complete this delivery' using errcode='42501';
  end if;
 elsif not private.has_store_permission(v_order.store_id,'orders.manage') then
  raise exception 'Only the assigned active delivery member or store manager can complete this delivery' using errcode='42501';
 end if;
 if v_order.status<>'out_for_delivery' or v_order.billing_status<>'billed' then raise exception 'Only billed orders already out for delivery can be completed' using errcode='23514'; end if;
 select * into v_verification from public.store_order_delivery_verifications where store_order_id=v_order.id for update;
 if not found then raise exception 'Customer delivery code has not been generated' using errcode='23514'; end if;
 if v_verification.verified_at is not null then raise exception 'Delivery code has already been used' using errcode='23514'; end if;
 if v_verification.otp_expires_at<now() then raise exception 'Delivery code has expired; ask the customer to generate a new code' using errcode='23514'; end if;
 if v_verification.otp_attempt_count>=5 then raise exception 'Too many incorrect attempts; ask the customer to generate a new code' using errcode='42501'; end if;
 if v_verification.otp_hash<>extensions.digest(v_verification.otp_salt||pg_catalog.convert_to(p_otp,'UTF8'),'sha256') then
  update public.store_order_delivery_verifications set otp_attempt_count=otp_attempt_count+1,updated_at=now() where id=v_verification.id;
  return jsonb_build_object('error','Incorrect delivery code','attempts_remaining',greatest(0,4-v_verification.otp_attempt_count));
 end if;
 if p_proof_storage_path is not null then
  if p_proof_storage_path not like v_order.store_id::text||'/'||v_order.id::text||'/%' then raise exception 'Proof file path does not match this store order' using errcode='22023'; end if;
  if not exists(select 1 from storage.objects where bucket_id='delivery-proofs' and name=p_proof_storage_path) then raise exception 'Uploaded proof photo was not found' using errcode='22023'; end if;
 end if;
 update public.store_order_delivery_verifications set verified_at=now(),verified_by=v_user,proof_storage_path=p_proof_storage_path,recipient_name=nullif(btrim(p_recipient_name),''),delivery_note=nullif(btrim(p_note),''),updated_at=now() where id=v_verification.id;
 -- Fulfil billed lines before changing the order status: the delivery-completion
 -- guard rejects a delivered order while any accepted line remains unfulfilled.
 update public.store_order_items set fulfilment_status='fulfilled' where store_order_id=v_order.id and store_id=v_order.store_id and fulfilment_status='billed';
 update public.store_orders set status='delivered',delivered_at=now(),updated_at=now() where id=v_order.id;
 insert into public.store_order_events(store_order_id,store_id,event_type,previous_status,new_status,note,metadata,created_by)
 values(v_order.id,v_order.store_id,'delivered',v_order.status,'delivered',nullif(btrim(p_note),''),jsonb_build_object('delivery_assignee_user_id',v_order.delivery_assignee_user_id,'completion_channel','customer_otp','otp_verified',true,'proof_attached',p_proof_storage_path is not null,'recipient_name',nullif(btrim(p_recipient_name),'')),v_user);
 return jsonb_build_object('store_order_id',v_order.id,'status','delivered','delivered_at',now(),'otp_verified',true,'proof_attached',p_proof_storage_path is not null);
end; $function$
;

-- Delivery proof storage authorization must track current membership too.
-- An old batch assignment must not preserve a former employee's access.
drop policy if exists lokli_delivery_proof_upload_assigned on storage.objects;
create policy lokli_delivery_proof_upload_assigned
on storage.objects for insert to authenticated
with check (
  bucket_id = 'delivery-proofs'
  and array_length(storage.foldername(name), 1) = 3
  and lower(storage.extension(name)) = any(array['jpg','jpeg','png','webp'])
  and exists (
    select 1
    from public.store_orders so
    join public.store_order_delivery_batches b
      on b.store_order_id = so.id and b.store_id = so.store_id
    where so.store_id::text = (storage.foldername(name))[1]
      and so.id::text = (storage.foldername(name))[2]
      and b.id::text = (storage.foldername(name))[3]
      and b.status = 'out_for_delivery'
      and so.status = 'out_for_delivery'
      and (
        (
          b.delivery_assignee_user_id = (select auth.uid())
          and exists (
            select 1 from public.store_memberships sm
            where sm.store_id = so.store_id
              and sm.user_id = (select auth.uid())
              and sm.status = 'active'
              and sm.role <> 'viewer'
          )
        )
        or private.has_store_permission(so.store_id, 'orders.manage')
      )
  )
);

drop policy if exists lokli_delivery_proof_read_scoped on storage.objects;
create policy lokli_delivery_proof_read_scoped
on storage.objects for select to authenticated
using (
  bucket_id = 'delivery-proofs'
  and array_length(storage.foldername(name), 1) = 3
  and exists (
    select 1
    from public.store_orders so
    join public.store_order_delivery_batches b
      on b.store_order_id = so.id and b.store_id = so.store_id
    where so.store_id::text = (storage.foldername(name))[1]
      and so.id::text = (storage.foldername(name))[2]
      and b.id::text = (storage.foldername(name))[3]
      and (
        so.customer_id = (select auth.uid())
        or (
          b.delivery_assignee_user_id = (select auth.uid())
          and exists (
            select 1 from public.store_memberships sm
            where sm.store_id = so.store_id
              and sm.user_id = (select auth.uid())
              and sm.status = 'active'
              and sm.role <> 'viewer'
          )
        )
        or private.has_store_permission(so.store_id, 'orders.read')
      )
  )
);

drop policy if exists lokli_delivery_proof_delete_assigned on storage.objects;
create policy lokli_delivery_proof_delete_assigned
on storage.objects for delete to authenticated
using (
  bucket_id = 'delivery-proofs'
  and array_length(storage.foldername(name), 1) = 3
  and exists (
    select 1
    from public.store_orders so
    join public.store_order_delivery_batches b
      on b.store_order_id = so.id and b.store_id = so.store_id
    where so.store_id::text = (storage.foldername(name))[1]
      and so.id::text = (storage.foldername(name))[2]
      and b.id::text = (storage.foldername(name))[3]
      and b.status = 'out_for_delivery'
      and so.status = 'out_for_delivery'
      and (
        (
          b.delivery_assignee_user_id = (select auth.uid())
          and exists (
            select 1 from public.store_memberships sm
            where sm.store_id = so.store_id
              and sm.user_id = (select auth.uid())
              and sm.status = 'active'
              and sm.role <> 'viewer'
          )
        )
        or private.has_store_permission(so.store_id, 'orders.manage')
      )
  )
);
