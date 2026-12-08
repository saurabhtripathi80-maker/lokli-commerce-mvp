-- Delivery OTP verification and private proof-of-delivery storage.
create table if not exists public.store_order_delivery_verifications (
  id uuid primary key default gen_random_uuid(),
  store_order_id uuid not null unique references public.store_orders(id) on delete cascade,
  store_id uuid not null references public.stores(id) on delete cascade,
  customer_id uuid not null references auth.users(id) on delete cascade,
  otp_salt bytea not null,
  otp_hash bytea not null,
  otp_expires_at timestamptz not null,
  otp_attempt_count integer not null default 0 check (otp_attempt_count between 0 and 5),
  verified_at timestamptz,
  verified_by uuid references auth.users(id) on delete set null,
  proof_storage_path text,
  recipient_name text,
  delivery_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint delivery_verification_proof_path_check check (
    proof_storage_path is null or proof_storage_path like store_id::text || '/' || store_order_id::text || '/%'
  )
);
create index if not exists store_order_delivery_verifications_store_idx on public.store_order_delivery_verifications(store_id, updated_at desc);
alter table public.store_order_delivery_verifications enable row level security;
revoke all on public.store_order_delivery_verifications from anon, authenticated;
grant select on public.store_order_delivery_verifications to authenticated;
drop policy if exists store_order_delivery_verifications_read_scoped on public.store_order_delivery_verifications;
create policy store_order_delivery_verifications_read_scoped on public.store_order_delivery_verifications for select to authenticated
using (customer_id=(select auth.uid()) or private.has_store_permission(store_id,'orders.read'));

create or replace function public.issue_lokli_delivery_otp(p_store_order_id uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare v_user uuid := (select auth.uid()); v_order public.store_orders%rowtype; v_code text; v_salt bytea;
begin
  if v_user is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if p_store_order_id is null then raise exception 'Order is required' using errcode='22023'; end if;
  select * into v_order from public.store_orders where id=p_store_order_id and customer_id=v_user for update;
  if not found then raise exception 'Order not found' using errcode='P0002'; end if;
  if v_order.status<>'out_for_delivery' or v_order.billing_status<>'billed' then raise exception 'Delivery code is available only while the billed order is out for delivery' using errcode='23514'; end if;
  if exists(select 1 from public.store_order_delivery_verifications where store_order_id=v_order.id and verified_at is not null) then raise exception 'Delivery has already been verified' using errcode='23514'; end if;
  v_code:=lpad((floor(random()*1000000))::bigint::text,6,'0');
  v_salt:=extensions.gen_random_bytes(16);
  insert into public.store_order_delivery_verifications(store_order_id,store_id,customer_id,otp_salt,otp_hash,otp_expires_at,otp_attempt_count,updated_at)
  values(v_order.id,v_order.store_id,v_order.customer_id,v_salt,extensions.digest(v_salt||pg_catalog.convert_to(v_code,'UTF8'),'sha256'),now()+interval '30 minutes',0,now())
  on conflict(store_order_id) do update set otp_salt=excluded.otp_salt,otp_hash=excluded.otp_hash,otp_expires_at=excluded.otp_expires_at,otp_attempt_count=0,updated_at=now()
  where public.store_order_delivery_verifications.verified_at is null;
  return jsonb_build_object('store_order_id',v_order.id,'code',v_code,'expires_at',now()+interval '30 minutes');
end;
$$;

create or replace function public.complete_lokli_delivery_verified(p_store_order_id uuid,p_otp text,p_proof_storage_path text default null,p_recipient_name text default null,p_note text default null)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare v_user uuid := (select auth.uid()); v_order public.store_orders%rowtype; v_verification public.store_order_delivery_verifications%rowtype;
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
    raise exception 'Incorrect delivery code' using errcode='28000';
  end if;
  if p_proof_storage_path is not null and p_proof_storage_path not like v_order.store_id::text||'/'||v_order.id::text||'/%' then raise exception 'Proof file path does not match this store order' using errcode='22023'; end if;
  update public.store_order_delivery_verifications set verified_at=now(),verified_by=v_user,proof_storage_path=p_proof_storage_path,recipient_name=nullif(btrim(p_recipient_name),''),delivery_note=nullif(btrim(p_note),''),updated_at=now() where id=v_verification.id;
  update public.store_orders set status='delivered',delivered_at=now(),updated_at=now() where id=v_order.id;
  update public.store_order_items set fulfilment_status=case when reserved_quantity>0 then 'fulfilled' else fulfilment_status end where store_order_id=v_order.id and store_id=v_order.store_id;
  insert into public.store_order_events(store_order_id,store_id,event_type,previous_status,new_status,note,metadata,created_by)
  values(v_order.id,v_order.store_id,'delivered',v_order.status,'delivered',nullif(btrim(p_note),''),jsonb_build_object('delivery_assignee_user_id',v_order.delivery_assignee_user_id,'completion_channel','customer_otp','otp_verified',true,'proof_attached',p_proof_storage_path is not null,'recipient_name',nullif(btrim(p_recipient_name),'')),v_user);
  return jsonb_build_object('store_order_id',v_order.id,'status','delivered','delivered_at',now(),'otp_verified',true,'proof_attached',p_proof_storage_path is not null);
end;
$$;
revoke all on function public.issue_lokli_delivery_otp(uuid) from public,anon;
grant execute on function public.issue_lokli_delivery_otp(uuid) to authenticated;
revoke all on function public.complete_lokli_delivery_verified(uuid,text,text,text,text) from public,anon;
grant execute on function public.complete_lokli_delivery_verified(uuid,text,text,text,text) to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('delivery-proofs','delivery-proofs',false,5242880,array['image/jpeg','image/png','image/webp'])
on conflict(id) do update set public=false,file_size_limit=5242880,allowed_mime_types=array['image/jpeg','image/png','image/webp'];
drop policy if exists lokli_delivery_proof_upload_assigned on storage.objects;
create policy lokli_delivery_proof_upload_assigned on storage.objects for insert to authenticated
with check(bucket_id='delivery-proofs' and array_length(storage.foldername(name),1)=2 and exists(
  select 1 from public.store_orders so where so.id=(storage.foldername(name))[2]::uuid and so.store_id=(storage.foldername(name))[1]::uuid
  and (so.delivery_assignee_user_id=(select auth.uid()) or private.has_store_permission(so.store_id,'orders.manage')) and so.status='out_for_delivery'));
drop policy if exists lokli_delivery_proof_read_scoped on storage.objects;
create policy lokli_delivery_proof_read_scoped on storage.objects for select to authenticated
using(bucket_id='delivery-proofs' and array_length(storage.foldername(name),1)=2 and exists(
  select 1 from public.store_orders so where so.id=(storage.foldername(name))[2]::uuid and so.store_id=(storage.foldername(name))[1]::uuid
  and (so.customer_id=(select auth.uid()) or so.delivery_assignee_user_id=(select auth.uid()) or private.has_store_permission(so.store_id,'orders.read'))));
