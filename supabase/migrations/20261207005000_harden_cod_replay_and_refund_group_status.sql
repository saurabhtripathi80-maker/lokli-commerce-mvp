do $repair$
declare
  v_def text;
  v_old text := E'    return pg_catalog.jsonb_build_object(''payment_id'',v_existing.id,''payment_status'',v_order.payment_status,''idempotent_replay'',true);';
  v_new text := E'    select * into v_sale from public.pos_sales where source_store_order_id=p_store_order_id and store_id=v_order.store_id for update;\n    if not found then raise exception ''POS bill for this order was not found'' using errcode=''P0002''; end if;\n    select coalesce(sum(amount_paise),0)::bigint into v_paid from public.pos_payments where sale_id=v_sale.id and store_id=v_order.store_id;\n    return pg_catalog.jsonb_build_object(''payment_id'',v_existing.id,''collected_paise'',v_existing.amount_paise,''remaining_paise'',greatest(0,v_order.billed_total_paise-v_paid),''payment_status'',v_order.payment_status,''idempotent_replay'',true);';
begin
  select pg_catalog.pg_get_functiondef('public.record_lokli_order_payment_collection(uuid,bigint,text,text,uuid)'::regprocedure) into v_def;
  if pg_catalog.strpos(v_def,v_old)=0 then raise exception 'COD idempotency return anchor not found'; end if;
  v_def:=pg_catalog.replace(v_def,v_old,v_new);
  execute v_def;
end;
$repair$;

create or replace function private.sync_online_order_billed_total()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_checkout_group_id uuid;
begin
  if new.source_store_order_id is not null then
    update public.store_orders
    set billing_status='billed',
        billed_total_paise=new.grand_total_paise,
        payment_status=case when payment_status in ('paid','cod_due') then payment_status else 'paid' end,
        updated_at=now()
    where id=new.source_store_order_id and store_id=new.store_id
    returning checkout_group_id into v_checkout_group_id;
    if v_checkout_group_id is not null then
      update public.checkout_groups cg
      set payment_status=case
        when exists(select 1 from public.store_orders so where so.checkout_group_id=v_checkout_group_id and so.payment_status='cod_due') then 'cod_due'
        when exists(select 1 from public.store_orders so where so.checkout_group_id=v_checkout_group_id and so.payment_status in ('pending','authorized','failed')) then 'pending'
        when exists(select 1 from public.store_orders so where so.checkout_group_id=v_checkout_group_id and so.payment_status='partially_refunded') then 'partially_refunded'
        when exists(select 1 from public.store_orders so where so.checkout_group_id=v_checkout_group_id and so.payment_status='refunded')
             and not exists(select 1 from public.store_orders so where so.checkout_group_id=v_checkout_group_id and so.payment_status='paid') then 'refunded'
        else 'paid'
      end
      where cg.id=v_checkout_group_id;
    end if;
  end if;
  return new;
end;
$function$;

create or replace function public.record_lokli_pos_payment_refund(
  p_payment_id uuid,p_amount_paise bigint,p_refund_method text,p_reference_note text,p_reason text,p_request_id uuid
)
returns jsonb language plpgsql security definer set search_path=''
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
  v_refunded bigint;
  v_sale_refunded bigint;
begin
  if v_user_id is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if p_payment_id is null or p_request_id is null then raise exception 'Original payment and request id are required' using errcode='22023'; end if;
  if p_amount_paise is null or p_amount_paise<=0 then raise exception 'Refund amount must be positive integer paise' using errcode='22023'; end if;
  if v_method not in ('cash','upi','card','bank_transfer','cheque','other') then raise exception 'Unsupported refund method' using errcode='22023'; end if;
  if v_reference is not null and length(v_reference)>120 then raise exception 'Refund reference must be 120 characters or fewer' using errcode='22023'; end if;
  if length(v_reason)<3 or length(v_reason)>300 then raise exception 'Refund reason must be 3 to 300 characters' using errcode='22023'; end if;
  select * into v_payment from public.pos_payments where id=p_payment_id for update;
  if not found then raise exception 'Original payment not found' using errcode='P0002'; end if;
  if not private.has_store_permission(v_payment.store_id,'payments.refund') then raise exception 'Refund permission required for this store' using errcode='42501'; end if;
  select * into v_sale from public.pos_sales where id=v_payment.sale_id and store_id=v_payment.store_id for update;
  if not found or v_sale.status<>'completed' then raise exception 'Only completed POS sales can be refunded' using errcode='23514'; end if;
  if v_sale.source_store_order_id is not null then
    select * into v_order from public.store_orders where id=v_sale.source_store_order_id and store_id=v_sale.store_id for update;
    if not found or v_order.payment_status not in ('paid','partially_refunded') then
      raise exception 'Online order refunds can be recorded only against an already paid order' using errcode='23514';
    end if;
  end if;
  v_fingerprint:=pg_catalog.md5(p_payment_id::text||'|'||p_amount_paise::text||'|'||v_method||'|'||coalesce(v_reference,'')||'|'||v_reason);
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_payment.store_id::text||':'||p_request_id::text,0));
  select * into v_existing from public.pos_payment_refunds where store_id=v_payment.store_id and request_id=p_request_id;
  if found then
    if v_existing.payment_id<>p_payment_id or v_existing.request_fingerprint<>v_fingerprint then raise exception 'Request id has already been used for a different refund' using errcode='23505'; end if;
    return pg_catalog.jsonb_build_object('refund_id',v_existing.id,'amount_paise',v_existing.amount_paise,'idempotent_replay',true);
  end if;
  select coalesce(sum(amount_paise),0)::bigint into v_refunded from public.pos_payment_refunds where store_id=v_payment.store_id and payment_id=p_payment_id;
  if p_amount_paise>v_payment.amount_paise-v_refunded then raise exception 'Refund exceeds the remaining refundable amount for this payment' using errcode='23514'; end if;
  insert into public.pos_payment_refunds(store_id,sale_id,payment_id,amount_paise,refund_method,reference_note,reason,request_id,request_fingerprint,recorded_by)
  values(v_payment.store_id,v_sale.id,v_payment.id,p_amount_paise,v_method,v_reference,v_reason,p_request_id,v_fingerprint,v_user_id)
  returning * into v_existing;
  if v_sale.source_store_order_id is not null then
    select coalesce(sum(r.amount_paise),0)::bigint into v_sale_refunded from public.pos_payment_refunds r where r.store_id=v_sale.store_id and r.sale_id=v_sale.id;
    update public.store_orders set payment_status=case when v_sale_refunded>=v_sale.grand_total_paise then 'refunded' else 'partially_refunded' end,updated_at=pg_catalog.now()
    where id=v_sale.source_store_order_id and store_id=v_sale.store_id;
    update public.checkout_groups cg set payment_status=case
      when exists(select 1 from public.store_orders so where so.checkout_group_id=v_order.checkout_group_id and so.payment_status='cod_due') then 'cod_due'
      when exists(select 1 from public.store_orders so where so.checkout_group_id=v_order.checkout_group_id and so.payment_status in ('pending','authorized','failed')) then 'pending'
      when exists(select 1 from public.store_orders so where so.checkout_group_id=v_order.checkout_group_id and so.payment_status='partially_refunded') then 'partially_refunded'
      when exists(select 1 from public.store_orders so where so.checkout_group_id=v_order.checkout_group_id and so.payment_status='refunded')
           and not exists(select 1 from public.store_orders so where so.checkout_group_id=v_order.checkout_group_id and so.payment_status='paid') then 'refunded'
      else 'paid'
    end where cg.id=v_order.checkout_group_id;
  end if;
  return pg_catalog.jsonb_build_object('refund_id',v_existing.id,'amount_paise',p_amount_paise,'remaining_refundable_paise',v_payment.amount_paise-v_refunded-p_amount_paise,'idempotent_replay',false);
end;
$function$;

create index if not exists pos_payment_refunds_store_created_idx on public.pos_payment_refunds(store_id,created_at desc);