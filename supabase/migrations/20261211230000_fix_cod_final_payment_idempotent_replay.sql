-- Allow a successful final COD collection to be safely retried after a lost response.
-- The current live RPC body is preserved; only duplicate replay ordering and actor binding change.

create or replace function public.record_lokli_order_payment_collection(
 p_store_order_id uuid,
 p_amount_paise bigint,
 p_payment_method text,
 p_reference_note text default null,
 p_request_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $function$
declare
 v_user_id uuid := (select auth.uid());
 v_order public.store_orders%rowtype;
 v_sale_id uuid;
 v_existing public.pos_payments%rowtype;
 v_method text := lower(btrim(coalesce(p_payment_method,'')));
 v_reference text := nullif(btrim(p_reference_note),'');
 v_fingerprint text;
 v_paid bigint;
 v_balance bigint;
 v_new_paid bigint;
begin
 if v_user_id is null then
  raise exception 'Authentication required' using errcode='42501';
 end if;
 if p_store_order_id is null or p_request_id is null then
  raise exception 'Order and request id are required' using errcode='22023';
 end if;
 if p_amount_paise is null or p_amount_paise<=0 then
  raise exception 'Collection amount must be positive integer paise' using errcode='22023';
 end if;
 if v_method not in ('cash','upi','card','bank_transfer','cheque','wallet','other') then
  raise exception 'Unsupported payment method' using errcode='22023';
 end if;
 if v_reference is not null and length(v_reference)>100 then
  raise exception 'Reference must be 100 characters or fewer' using errcode='22023';
 end if;

 select * into v_order from public.store_orders where id=p_store_order_id for update;
 if not found then raise exception 'Store order not found' using errcode='P0002'; end if;
 if not private.has_store_permission(v_order.store_id,'pos.sell') then
  raise exception 'POS permission required for COD collection' using errcode='42501';
 end if;
 if v_order.status not in ('out_for_delivery','delivered') then
  raise exception 'COD can be collected only during delivery or after delivery' using errcode='23514';
 end if;
 if v_order.billing_status<>'billed' or v_order.billed_total_paise is null then
  raise exception 'Complete all POS invoices before collecting COD' using errcode='23514';
 end if;

 v_fingerprint:=pg_catalog.md5(p_store_order_id::text||'|'||p_amount_paise::text||'|'||v_method||'|'||coalesce(v_reference,''));
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_order.store_id::text||':'||p_request_id::text,0));

 -- Resolve an exact retry before requiring cod_due: a successful final collection
 -- has already changed the order status to paid.
 select * into v_existing
 from public.pos_payments
 where store_id=v_order.store_id and request_id=p_request_id;

 if found then
  if not exists (
    select 1 from public.pos_sales s
    where s.id=v_existing.sale_id
      and s.store_id=v_order.store_id
      and s.source_store_order_id=p_store_order_id
  ) or v_existing.amount_paise<>p_amount_paise
    or v_existing.payment_method<>v_method
    or coalesce(v_existing.reference_note,'')<>coalesce(v_reference,'')
    or coalesce(v_existing.request_fingerprint,'')<>v_fingerprint
    or v_existing.received_by is distinct from v_user_id then
   raise exception 'Request id has already been used for another payment or cashier'
     using errcode='23505';
  end if;

  select coalesce(sum(pp.amount_paise),0)::bigint into v_paid
  from public.pos_payments pp
  join public.pos_sales ps on ps.id=pp.sale_id and ps.store_id=pp.store_id
  where ps.source_store_order_id=p_store_order_id and ps.store_id=v_order.store_id;

  return pg_catalog.jsonb_build_object(
   'payment_id',v_existing.id,
   'collected_paise',v_existing.amount_paise,
   'remaining_paise',greatest(0,v_order.billed_total_paise-v_paid),
   'payment_status',v_order.payment_status,
   'idempotent_replay',true
  );
 end if;

 -- New collection is still COD-only.
 if v_order.payment_status<>'cod_due' then
  raise exception 'This order is not awaiting COD collection' using errcode='23514';
 end if;

 select s.id into v_sale_id
 from public.pos_sales s
 where s.source_store_order_id=p_store_order_id and s.store_id=v_order.store_id
 order by s.created_at asc,s.id asc
 limit 1
 for update;

 if v_sale_id is null then
  raise exception 'POS invoices for this order were not found' using errcode='P0002';
 end if;

 select coalesce(sum(pp.amount_paise),0)::bigint into v_paid
 from public.pos_payments pp
 join public.pos_sales ps on ps.id=pp.sale_id and ps.store_id=pp.store_id
 where ps.source_store_order_id=p_store_order_id and ps.store_id=v_order.store_id;

 v_balance:=v_order.billed_total_paise-v_paid;
 if v_balance<=0 then raise exception 'This order has no outstanding COD balance' using errcode='23514'; end if;
 if p_amount_paise>v_balance then raise exception 'Collection exceeds the remaining COD balance' using errcode='23514'; end if;

 insert into public.pos_payments(
  sale_id,store_id,payment_method,amount_paise,reference_note,received_by,request_id,request_fingerprint
 ) values(
  v_sale_id,v_order.store_id,v_method,p_amount_paise,v_reference,v_user_id,p_request_id,v_fingerprint
 ) returning * into v_existing;

 v_new_paid:=v_paid+p_amount_paise;
 if v_new_paid>=v_order.billed_total_paise then
  update public.store_orders set payment_status='paid',updated_at=pg_catalog.now() where id=v_order.id;
  update public.checkout_groups cg set payment_status=case
   when exists(select 1 from public.store_orders so where so.checkout_group_id=v_order.checkout_group_id and so.payment_status='cod_due') then 'cod_due'
   when exists(select 1 from public.store_orders so where so.checkout_group_id=v_order.checkout_group_id and so.payment_status in ('pending','authorized','failed')) then 'pending'
   when not exists(select 1 from public.store_orders so where so.checkout_group_id=v_order.checkout_group_id and so.payment_status<>'refunded') then 'refunded'
   when exists(select 1 from public.store_orders so where so.checkout_group_id=v_order.checkout_group_id and so.payment_status in ('partially_refunded','refunded')) then 'partially_refunded'
   else 'paid' end
  where cg.id=v_order.checkout_group_id;
 end if;

 return pg_catalog.jsonb_build_object(
  'payment_id',v_existing.id,
  'collected_paise',p_amount_paise,
  'remaining_paise',greatest(0,v_order.billed_total_paise-v_new_paid),
  'payment_status',case when v_new_paid>=v_order.billed_total_paise then 'paid' else 'cod_due' end,
  'idempotent_replay',false
 );
end;
$function$;

revoke all on function public.record_lokli_order_payment_collection(uuid,bigint,text,text,uuid) from public,anon;
grant execute on function public.record_lokli_order_payment_collection(uuid,bigint,text,text,uuid) to authenticated;
