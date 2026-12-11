-- Allow exact online-order refund retries after a full refund changes order status to refunded.
-- Also bind the replay to the original cashier to prevent cross-actor request reuse.

create or replace function public.record_lokli_pos_payment_refund(
 p_payment_id uuid,
 p_amount_paise bigint,
 p_refund_method text,
 p_reference_note text,
 p_reason text,
 p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $function$
declare
 v_user_id uuid := (select auth.uid());
 v_payment public.pos_payments%rowtype;
 v_sale public.pos_sales%rowtype;
 v_order public.store_orders%rowtype;
 v_existing public.pos_payment_refunds%rowtype;
 v_method text:=lower(btrim(coalesce(p_refund_method,'')));
 v_reference text:=nullif(btrim(coalesce(p_reference_note,'')),'');
 v_reason text:=btrim(coalesce(p_reason,''));
 v_fingerprint text;
 v_refunded_for_payment bigint;
 v_order_refunded bigint;
 v_order_paid bigint;
begin
 if v_user_id is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if p_payment_id is null or p_request_id is null then
  raise exception 'Original payment and request id are required' using errcode='22023';
 end if;
 if p_amount_paise is null or p_amount_paise<=0 then
  raise exception 'Refund amount must be positive integer paise' using errcode='22023';
 end if;
 if v_method not in ('cash','upi','card','bank_transfer','cheque','wallet','other') then
  raise exception 'Unsupported refund method' using errcode='22023';
 end if;
 if v_reference is not null and length(v_reference)>120 then
  raise exception 'Refund reference must be 120 characters or fewer' using errcode='22023';
 end if;
 if length(v_reason)<3 or length(v_reason)>300 then
  raise exception 'Refund reason must be 3 to 300 characters' using errcode='22023';
 end if;

 select * into v_payment from public.pos_payments where id=p_payment_id for update;
 if not found then raise exception 'Original payment not found' using errcode='P0002'; end if;
 if not private.has_store_permission(v_payment.store_id,'payments.refund') then
  raise exception 'Refund permission required for this store' using errcode='42501';
 end if;
 select * into v_sale from public.pos_sales
 where id=v_payment.sale_id and store_id=v_payment.store_id for update;
 if not found or v_sale.status<>'completed' then
  raise exception 'Only completed POS sales can be refunded' using errcode='23514';
 end if;

 if v_sale.source_store_order_id is not null then
  select * into v_order from public.store_orders
  where id=v_sale.source_store_order_id and store_id=v_sale.store_id for update;
  if not found then raise exception 'Linked online order not found' using errcode='P0002'; end if;
 end if;

 v_fingerprint:=pg_catalog.md5(
  p_payment_id::text||'|'||p_amount_paise::text||'|'||v_method||'|'||coalesce(v_reference,'')||'|'||v_reason
 );
 perform pg_catalog.pg_advisory_xact_lock(
  pg_catalog.hashtextextended(v_payment.store_id::text||':'||p_request_id::text,0)
 );

 -- Resolve an exact retry before requiring the order to remain paid.
 -- A successful final refund changes an online order to 'refunded'.
 select * into v_existing
 from public.pos_payment_refunds
 where store_id=v_payment.store_id and request_id=p_request_id;

 if found then
  if v_existing.payment_id<>p_payment_id
     or v_existing.request_fingerprint<>v_fingerprint
     or v_existing.recorded_by is distinct from v_user_id then
   raise exception 'Request id has already been used for a different refund or cashier'
     using errcode='23505';
  end if;
  return pg_catalog.jsonb_build_object(
   'refund_id',v_existing.id,
   'amount_paise',v_existing.amount_paise,
   'idempotent_replay',true
  );
 end if;

 if v_sale.source_store_order_id is not null
    and v_order.payment_status not in ('paid','partially_refunded') then
  raise exception 'Online order refunds can be recorded only against an already paid order'
    using errcode='23514';
 end if;

 select coalesce(sum(r.amount_paise),0)::bigint into v_refunded_for_payment
 from public.pos_payment_refunds r
 where r.store_id=v_payment.store_id and r.payment_id=p_payment_id;

 if p_amount_paise>v_payment.amount_paise-v_refunded_for_payment then
  raise exception 'Refund exceeds the remaining refundable amount for this payment'
    using errcode='23514';
 end if;

 insert into public.pos_payment_refunds(
  store_id,sale_id,payment_id,amount_paise,refund_method,reference_note,
  reason,request_id,request_fingerprint,recorded_by
 ) values(
  v_payment.store_id,v_sale.id,v_payment.id,p_amount_paise,v_method,v_reference,
  v_reason,p_request_id,v_fingerprint,v_user_id
 ) returning * into v_existing;

 if v_sale.source_store_order_id is not null then
  select coalesce(sum(r.amount_paise),0)::bigint into v_order_refunded
  from public.pos_payment_refunds r
  join public.pos_sales s on s.id=r.sale_id and s.store_id=r.store_id
  where s.source_store_order_id=v_order.id and s.store_id=v_order.store_id;

  select coalesce(sum(p.amount_paise),0)::bigint into v_order_paid
  from public.pos_payments p
  join public.pos_sales s on s.id=p.sale_id and s.store_id=p.store_id
  where s.source_store_order_id=v_order.id and s.store_id=v_order.store_id;

  update public.store_orders
  set payment_status=case when v_order_refunded>=v_order_paid then 'refunded' else 'partially_refunded' end,
      updated_at=pg_catalog.now()
  where id=v_order.id and store_id=v_order.store_id;

  update public.checkout_groups cg set payment_status=case
   when exists(select 1 from public.store_orders so where so.checkout_group_id=v_order.checkout_group_id and so.payment_status='cod_due') then 'cod_due'
   when exists(select 1 from public.store_orders so where so.checkout_group_id=v_order.checkout_group_id and so.payment_status in ('pending','authorized','failed')) then 'pending'
   when not exists(select 1 from public.store_orders so where so.checkout_group_id=v_order.checkout_group_id and so.payment_status<>'refunded') then 'refunded'
   when exists(select 1 from public.store_orders so where so.checkout_group_id=v_order.checkout_group_id and so.payment_status in ('partially_refunded','refunded')) then 'partially_refunded'
   else 'paid' end
  where cg.id=v_order.checkout_group_id;
 end if;

 return pg_catalog.jsonb_build_object(
  'refund_id',v_existing.id,
  'amount_paise',p_amount_paise,
  'remaining_refundable_paise',v_payment.amount_paise-v_refunded_for_payment-p_amount_paise,
  'idempotent_replay',false
 );
end;
$function$;

revoke all on function public.record_lokli_pos_payment_refund(uuid,bigint,text,text,text,uuid) from public,anon;
grant execute on function public.record_lokli_pos_payment_refund(uuid,bigint,text,text,text,uuid) to authenticated;
