alter table public.purchase_supplier_invoices
  add column if not exists due_date date,
  add column if not exists paid_amount_paise bigint not null default 0 check (paid_amount_paise >= 0),
  add column if not exists payment_status text not null default 'unpaid'
    check (payment_status in ('unpaid','partially_paid','paid'));

alter table public.purchase_supplier_invoices
  drop constraint if exists purchase_supplier_invoice_paid_balance_check;
alter table public.purchase_supplier_invoices
  add constraint purchase_supplier_invoice_paid_balance_check
  check (paid_amount_paise <= invoice_total_paise);

create table if not exists public.purchase_supplier_invoice_payments (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.purchase_supplier_invoices(id) on delete restrict,
  purchase_order_id uuid not null references public.purchase_orders(id) on delete restrict,
  amount_paise bigint not null check (amount_paise > 0),
  payment_method text not null check (payment_method in ('upi','neft','rtgs','imps','cheque','cash','other')),
  payment_date date not null,
  reference_number text,
  note text,
  idempotency_key uuid not null unique,
  recorded_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);
create index if not exists purchase_supplier_invoice_payments_invoice_idx
  on public.purchase_supplier_invoice_payments(invoice_id,payment_date desc,created_at desc);

alter table public.purchase_supplier_invoice_payments enable row level security;
drop policy if exists purchase_supplier_invoice_payments_read_party on public.purchase_supplier_invoice_payments;
create policy purchase_supplier_invoice_payments_read_party on public.purchase_supplier_invoice_payments
for select to authenticated using (private.can_read_lokli_purchase_order(purchase_order_id));
revoke all on public.purchase_supplier_invoice_payments from anon,authenticated;
grant select on public.purchase_supplier_invoice_payments to authenticated;

create or replace function private.set_lokli_supplier_invoice_due_date(p_invoice_id uuid,p_due_date date)
returns jsonb language plpgsql volatile security definer set search_path=''
as $$
declare v_invoice public.purchase_supplier_invoices%rowtype; v_po public.purchase_orders%rowtype;
begin
  if (select auth.uid()) is null then raise exception 'Authentication required' using errcode='42501'; end if;
  select * into v_invoice from public.purchase_supplier_invoices where id=p_invoice_id for update;
  if not found then raise exception 'Supplier invoice not found'; end if;
  select * into v_po from public.purchase_orders where id=v_invoice.purchase_order_id;
  if not private.is_lokli_org_member(v_po.buyer_organization_id,'retailer') then
    raise exception 'Buying retailer organisation access required' using errcode='42501';
  end if;
  if v_invoice.reconciliation_status not in ('matched','accepted_with_variance') then
    raise exception 'Review or accept the invoice before setting its payment due date';
  end if;
  if p_due_date is null then raise exception 'Payment due date is required'; end if;
  update public.purchase_supplier_invoices set due_date=p_due_date where id=v_invoice.id;
  return jsonb_build_object('invoice_id',v_invoice.id,'due_date',p_due_date);
end;
$$;
create or replace function public.set_lokli_supplier_invoice_due_date(p_invoice_id uuid,p_due_date date)
returns jsonb language sql volatile security invoker set search_path=''
as $$ select private.set_lokli_supplier_invoice_due_date(p_invoice_id,p_due_date); $$;
revoke all on function private.set_lokli_supplier_invoice_due_date(uuid,date) from public,anon,authenticated;
grant execute on function private.set_lokli_supplier_invoice_due_date(uuid,date) to authenticated;
revoke all on function public.set_lokli_supplier_invoice_due_date(uuid,date) from public,anon;
grant execute on function public.set_lokli_supplier_invoice_due_date(uuid,date) to authenticated;

create or replace function private.record_lokli_supplier_invoice_payment(
  p_invoice_id uuid,p_amount_paise bigint,p_payment_method text,p_payment_date date,
  p_reference_number text,p_note text,p_idempotency_key uuid
) returns jsonb language plpgsql volatile security definer set search_path=''
as $$
declare
  v_invoice public.purchase_supplier_invoices%rowtype;
  v_po public.purchase_orders%rowtype;
  v_existing uuid;
  v_payment_id uuid;
  v_balance bigint;
  v_new_paid bigint;
begin
  if (select auth.uid()) is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if p_idempotency_key is null then raise exception 'Idempotency key is required'; end if;
  if p_amount_paise is null or p_amount_paise<=0 then raise exception 'Payment amount must be greater than zero'; end if;
  if p_payment_method not in ('upi','neft','rtgs','imps','cheque','cash','other') then raise exception 'Unsupported payment method'; end if;
  if p_payment_date is null then raise exception 'Payment date is required'; end if;
  if p_payment_method in ('upi','neft','rtgs','imps') and length(btrim(coalesce(p_reference_number,'')))=0 then
    raise exception 'Add the UPI reference or bank UTR number';
  end if;
  select * into v_invoice from public.purchase_supplier_invoices where id=p_invoice_id for update;
  if not found then raise exception 'Supplier invoice not found'; end if;
  select * into v_po from public.purchase_orders where id=v_invoice.purchase_order_id;
  if not private.is_lokli_org_member(v_po.buyer_organization_id,'retailer') then
    raise exception 'Buying retailer organisation access required' using errcode='42501';
  end if;
  if v_invoice.reconciliation_status not in ('matched','accepted_with_variance') then
    raise exception 'Only reviewed supplier invoices can be paid';
  end if;
  select id into v_existing from public.purchase_supplier_invoice_payments where idempotency_key=p_idempotency_key;
  if v_existing is not null then
    return jsonb_build_object('payment_id',v_existing,'duplicate_request',true);
  end if;
  v_balance:=v_invoice.invoice_total_paise-v_invoice.paid_amount_paise;
  if p_amount_paise>v_balance then raise exception 'Payment exceeds the outstanding invoice balance'; end if;
  insert into public.purchase_supplier_invoice_payments(
    invoice_id,purchase_order_id,amount_paise,payment_method,payment_date,
    reference_number,note,idempotency_key,recorded_by
  ) values (
    v_invoice.id,v_po.id,p_amount_paise,p_payment_method,p_payment_date,
    nullif(btrim(p_reference_number),''),left(coalesce(p_note,''),500),p_idempotency_key,(select auth.uid())
  ) returning id into v_payment_id;
  v_new_paid:=v_invoice.paid_amount_paise+p_amount_paise;
  update public.purchase_supplier_invoices set
    paid_amount_paise=v_new_paid,
    payment_status=case when v_new_paid=invoice_total_paise then 'paid' else 'partially_paid' end
  where id=v_invoice.id;
  return jsonb_build_object('payment_id',v_payment_id,'paid_amount_paise',v_new_paid,
    'outstanding_paise',v_invoice.invoice_total_paise-v_new_paid,
    'payment_status',case when v_new_paid=v_invoice.invoice_total_paise then 'paid' else 'partially_paid' end);
end;
$$;
create or replace function public.record_lokli_supplier_invoice_payment(
  p_invoice_id uuid,p_amount_paise bigint,p_payment_method text,p_payment_date date,
  p_reference_number text,p_note text,p_idempotency_key uuid
) returns jsonb language sql volatile security invoker set search_path=''
as $$ select private.record_lokli_supplier_invoice_payment(p_invoice_id,p_amount_paise,p_payment_method,p_payment_date,p_reference_number,p_note,p_idempotency_key); $$;
revoke all on function private.record_lokli_supplier_invoice_payment(uuid,bigint,text,date,text,text,uuid) from public,anon,authenticated;
grant execute on function private.record_lokli_supplier_invoice_payment(uuid,bigint,text,date,text,text,uuid) to authenticated;
revoke all on function public.record_lokli_supplier_invoice_payment(uuid,bigint,text,date,text,text,uuid) from public,anon;
grant execute on function public.record_lokli_supplier_invoice_payment(uuid,bigint,text,date,text,text,uuid) to authenticated;

comment on table public.purchase_supplier_invoice_payments is 'Append-only manual supplier payment ledger; recording a payment does not initiate a bank transfer.';
