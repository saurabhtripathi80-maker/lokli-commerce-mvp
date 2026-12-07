do $constraint$
begin
  if not exists(select 1 from pg_constraint where conrelid='public.pos_payments'::regclass and conname='pos_payments_id_store_unique') then
    alter table public.pos_payments add constraint pos_payments_id_store_unique unique(id,store_id);
  end if;
end;
$constraint$;

create table if not exists public.pos_payment_refunds (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete restrict,
  sale_id uuid not null,
  payment_id uuid not null,
  amount_paise bigint not null check (amount_paise > 0),
  refund_method text not null check (refund_method in ('cash','upi','card','bank_transfer','cheque','other')),
  reference_note text check (reference_note is null or length(btrim(reference_note))<=120),
  reason text not null check (length(btrim(reason)) between 3 and 300),
  request_id uuid not null,
  request_fingerprint text not null,
  recorded_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  constraint pos_payment_refunds_sale_store_fk foreign key (sale_id,store_id) references public.pos_sales(id,store_id) on delete restrict,
  constraint pos_payment_refunds_payment_store_fk foreign key (payment_id,store_id) references public.pos_payments(id,store_id) on delete restrict,
  constraint pos_payment_refunds_store_request_unique unique (store_id,request_id)
);
create index if not exists pos_payment_refunds_sale_created_idx on public.pos_payment_refunds(store_id,sale_id,created_at desc);
create index if not exists pos_payment_refunds_payment_created_idx on public.pos_payment_refunds(store_id,payment_id,created_at desc);

alter table public.pos_payment_refunds enable row level security;
revoke all on public.pos_payment_refunds from anon,authenticated;
grant select on public.pos_payment_refunds to authenticated;
drop policy if exists pos_payment_refunds_manager_read on public.pos_payment_refunds;
create policy pos_payment_refunds_manager_read on public.pos_payment_refunds
for select to authenticated using (private.has_store_permission(store_id,'payments.read'));

create or replace function private.has_store_permission(p_store_id uuid, p_permission text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare v_org_id uuid;
begin
  if (select auth.uid()) is null or p_store_id is null or p_permission is null then return false; end if;
  if p_permission not in (
    'orders.read','orders.manage','inventory.read','inventory.history.read','inventory.adjust',
    'pos.sell','offers.manage','customers.read','customers.manage','khata.manage',
    'reports.read','team.manage','store.settings.manage','payments.read','payments.refund'
  ) then return false; end if;
  select s.organization_id into v_org_id
  from public.stores s join public.organizations o on o.id=s.organization_id
  where s.id=p_store_id and o.organization_type='retailer'
    and o.status<>'suspended' and s.status<>'suspended';
  if v_org_id is null then return false; end if;
  if private.has_org_role(v_org_id,array['owner','admin']::text[]) then return true; end if;
  case p_permission
    when 'orders.read' then return private.has_store_role(p_store_id,array['owner','admin','manager','cashier']::text[]);
    when 'orders.manage' then return private.has_store_role(p_store_id,array['owner','admin','manager']::text[]);
    when 'inventory.read' then return private.has_store_role(p_store_id,array['owner','admin','manager','cashier','stock_manager','viewer']::text[]);
    when 'inventory.history.read' then return private.has_store_role(p_store_id,array['owner','admin','manager','stock_manager']::text[]);
    when 'inventory.adjust' then return private.has_store_role(p_store_id,array['owner','admin','manager','stock_manager']::text[]);
    when 'pos.sell' then return private.has_store_role(p_store_id,array['owner','admin','manager','cashier']::text[]);
    when 'offers.manage' then return private.has_store_role(p_store_id,array['owner','admin','manager','stock_manager']::text[]);
    when 'customers.read' then return private.has_store_role(p_store_id,array['owner','admin','manager','cashier']::text[]);
    when 'customers.manage' then return private.has_store_role(p_store_id,array['owner','admin','manager']::text[]);
    when 'khata.manage' then return private.has_store_role(p_store_id,array['owner','admin','manager']::text[]);
    when 'reports.read' then return private.has_store_role(p_store_id,array['owner','admin','manager']::text[]);
    when 'team.manage' then return private.has_store_role(p_store_id,array['owner','admin','manager']::text[]);
    when 'store.settings.manage' then return private.has_store_role(p_store_id,array['owner','admin','manager']::text[]);
    when 'payments.read' then return private.has_store_role(p_store_id,array['owner','admin','manager']::text[]);
    when 'payments.refund' then return private.has_store_role(p_store_id,array['owner','admin','manager']::text[]);
    else return false;
  end case;
end;
$function$;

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
set search_path = ''
as $function$
declare
  v_user_id uuid := (select auth.uid());
  v_payment public.pos_payments%rowtype;
  v_sale public.pos_sales%rowtype;
  v_order public.store_orders%rowtype;
  v_existing public.pos_payment_refunds%rowtype;
  v_method text := lower(btrim(coalesce(p_refund_method,'')));
  v_reference text := nullif(btrim(coalesce(p_reference_note,'')),'');
  v_reason text := btrim(coalesce(p_reason,''));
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
    if not found or v_order.payment_status<>'paid' then
      raise exception 'Online order refunds can be recorded only after the order is fully paid' using errcode='23514';
    end if;
  end if;

  v_fingerprint:=pg_catalog.md5(p_payment_id::text||'|'||p_amount_paise::text||'|'||v_method||'|'||coalesce(v_reference,'')||'|'||v_reason);
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_payment.store_id::text||':'||p_request_id::text,0));
  select * into v_existing from public.pos_payment_refunds where store_id=v_payment.store_id and request_id=p_request_id;
  if found then
    if v_existing.payment_id<>p_payment_id or v_existing.request_fingerprint<>v_fingerprint then
      raise exception 'Request id has already been used for a different refund' using errcode='23505';
    end if;
    return pg_catalog.jsonb_build_object('refund_id',v_existing.id,'amount_paise',v_existing.amount_paise,'idempotent_replay',true);
  end if;

  select coalesce(sum(amount_paise),0)::bigint into v_refunded
  from public.pos_payment_refunds where store_id=v_payment.store_id and payment_id=p_payment_id;
  if p_amount_paise>v_payment.amount_paise-v_refunded then
    raise exception 'Refund exceeds the remaining refundable amount for this payment' using errcode='23514';
  end if;

  insert into public.pos_payment_refunds(store_id,sale_id,payment_id,amount_paise,refund_method,reference_note,reason,request_id,request_fingerprint,recorded_by)
  values(v_payment.store_id,v_sale.id,v_payment.id,p_amount_paise,v_method,v_reference,v_reason,p_request_id,v_fingerprint,v_user_id)
  returning * into v_existing;

  if v_sale.source_store_order_id is not null then
    select coalesce(sum(r.amount_paise),0)::bigint into v_sale_refunded
    from public.pos_payment_refunds r where r.store_id=v_sale.store_id and r.sale_id=v_sale.id;
    update public.store_orders set payment_status=case when v_sale_refunded>=v_sale.grand_total_paise then 'refunded' else 'partially_refunded' end,updated_at=pg_catalog.now()
    where id=v_sale.source_store_order_id and store_id=v_sale.store_id;
    update public.checkout_groups cg set payment_status=case
      when not exists(select 1 from public.store_orders so where so.checkout_group_id=v_order.checkout_group_id and so.payment_status not in ('paid','partially_refunded','refunded')) then
        case when exists(select 1 from public.store_orders so where so.checkout_group_id=v_order.checkout_group_id and so.payment_status='partially_refunded') then 'partially_refunded'
             when exists(select 1 from public.store_orders so where so.checkout_group_id=v_order.checkout_group_id and so.payment_status='refunded') then 'refunded'
             else 'paid' end
      else 'pending' end
    where cg.id=v_order.checkout_group_id;
  end if;

  return pg_catalog.jsonb_build_object('refund_id',v_existing.id,'amount_paise',p_amount_paise,'remaining_refundable_paise',v_payment.amount_paise-v_refunded-p_amount_paise,'idempotent_replay',false);
end;
$function$;

revoke all on function public.record_lokli_pos_payment_refund(uuid,bigint,text,text,text,uuid) from public,anon;
grant execute on function public.record_lokli_pos_payment_refund(uuid,bigint,text,text,text,uuid) to authenticated;