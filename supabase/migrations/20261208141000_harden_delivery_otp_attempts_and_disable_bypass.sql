create or replace function public.issue_lokli_delivery_otp(p_store_order_id uuid)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_user uuid:=(select auth.uid()); v_order public.store_orders%rowtype; v_code text; v_salt bytea; v_existing public.store_order_delivery_verifications%rowtype;
begin
 if v_user is null then raise exception 'Authentication required' using errcode='42501'; end if;
 select * into v_order from public.store_orders where id=p_store_order_id and customer_id=v_user for update;
 if not found then raise exception 'Order not found' using errcode='P0002'; end if;
 if v_order.status<>'out_for_delivery' or v_order.billing_status<>'billed' then raise exception 'Delivery code is available only while the billed order is out for delivery' using errcode='23514'; end if;
 select * into v_existing from public.store_order_delivery_verifications where store_order_id=v_order.id for update;
 if found and v_existing.verified_at is not null then raise exception 'Delivery has already been verified' using errcode='23514'; end if;
 if found and v_existing.updated_at>now()-interval '60 seconds' then raise exception 'Please wait one minute before generating another delivery code' using errcode='42501'; end if;
 v_code:=lpad((('x'||substr(encode(extensions.gen_random_bytes(4),'hex'),1,8))::bit(32)::bigint % 1000000)::text,6,'0');
 v_salt:=extensions.gen_random_bytes(16);
 insert into public.store_order_delivery_verifications(store_order_id,store_id,customer_id,otp_salt,otp_hash,otp_expires_at,otp_attempt_count,updated_at)
 values(v_order.id,v_order.store_id,v_order.customer_id,v_salt,extensions.digest(v_salt||pg_catalog.convert_to(v_code,'UTF8'),'sha256'),now()+interval '30 minutes',0,now())
 on conflict(store_order_id) do update set otp_salt=excluded.otp_salt,otp_hash=excluded.otp_hash,otp_expires_at=excluded.otp_expires_at,otp_attempt_count=0,updated_at=now()
 where public.store_order_delivery_verifications.verified_at is null;
 return jsonb_build_object('store_order_id',v_order.id,'code',v_code,'expires_at',now()+interval '30 minutes');
end; $$;
create or replace function public.complete_lokli_delivery_verified(p_store_order_id uuid,p_otp text,p_proof_storage_path text default null,p_recipient_name text default null,p_note text default null)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_user uuid:=(select auth.uid()); v_order public.store_orders%rowtype; v_verification public.store_order_delivery_verifications%rowtype;
begin
 if v_user is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if p_store_order_id is null or p_otp !~ '^[0-9]{6}$' then raise exception 'A valid six-digit delivery code is required' using errcode='22023'; end if;
 if p_recipient_name is not null and length(btrim(p_recipient_name))>120 then raise exception 'Recipient name must be 120 characters or fewer' using errcode='22023'; end if;
 if p_note is not null and length(btrim(p_note))>300 then raise exception 'Delivery note must be 300 characters or fewer' using errcode='22023'; end if;
 select * into v_order from public.store_orders where id=p_store_order_id for update;
 if not found then raise exception 'Order not found' using errcode='P0002'; end if;
 if v_order.delivery_assignee_user_id is distinct from v_user and not private.has_store_permission(v_order.store_id,'orders.manage') then raise exception 'Only the assigned delivery member or store manager can complete this delivery' using errcode='42501'; end if;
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
 update public.store_orders set status='delivered',delivered_at=now(),updated_at=now() where id=v_order.id;
 update public.store_order_items set fulfilment_status=case when reserved_quantity>0 then 'fulfilled' else fulfilment_status end where store_order_id=v_order.id and store_id=v_order.store_id;
 insert into public.store_order_events(store_order_id,store_id,event_type,previous_status,new_status,note,metadata,created_by)
 values(v_order.id,v_order.store_id,'delivered',v_order.status,'delivered',nullif(btrim(p_note),''),jsonb_build_object('delivery_assignee_user_id',v_order.delivery_assignee_user_id,'completion_channel','customer_otp','otp_verified',true,'proof_attached',p_proof_storage_path is not null,'recipient_name',nullif(btrim(p_recipient_name),'')),v_user);
 return jsonb_build_object('store_order_id',v_order.id,'status','delivered','delivered_at',now(),'otp_verified',true,'proof_attached',p_proof_storage_path is not null);
end; $$;
revoke all on function public.complete_lokli_delivery(uuid,text) from public,anon,authenticated;
