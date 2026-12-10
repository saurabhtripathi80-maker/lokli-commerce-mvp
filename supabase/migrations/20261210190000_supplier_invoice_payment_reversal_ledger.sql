begin;

create table if not exists public.purchase_supplier_invoice_payment_reversals (
 id uuid primary key default gen_random_uuid(),
 payment_id uuid not null references public.purchase_supplier_invoice_payments(id) on delete restrict,
 invoice_id uuid not null references public.purchase_supplier_invoices(id) on delete restrict,
 purchase_order_id uuid not null references public.purchase_orders(id) on delete restrict,
 amount_paise bigint not null check (amount_paise>0),
 reason text not null check (char_length(btrim(reason)) between 5 and 500),
 reversal_reference_number text,
 idempotency_key uuid not null unique,
 reversed_by uuid not null references auth.users(id),
 created_at timestamptz not null default now()
);
create index if not exists purchase_supplier_invoice_payment_reversals_payment_idx
 on public.purchase_supplier_invoice_payment_reversals(payment_id,created_at);
create index if not exists purchase_supplier_invoice_payment_reversals_invoice_idx
 on public.purchase_supplier_invoice_payment_reversals(invoice_id,created_at);
alter table public.purchase_supplier_invoice_payment_reversals enable row level security;
drop policy if exists purchase_supplier_invoice_payment_reversals_read_party on public.purchase_supplier_invoice_payment_reversals;
create policy purchase_supplier_invoice_payment_reversals_read_party
 on public.purchase_supplier_invoice_payment_reversals
 for select to authenticated using (private.can_read_lokli_purchase_order(purchase_order_id));
revoke all on public.purchase_supplier_invoice_payment_reversals from public,anon,authenticated;
grant select on public.purchase_supplier_invoice_payment_reversals to authenticated;

create or replace function private.record_lokli_supplier_invoice_payment(
 p_invoice_id uuid,p_amount_paise bigint,p_payment_method text,p_payment_date date,
 p_reference_number text,p_note text,p_idempotency_key uuid
)
returns jsonb language plpgsql volatile security definer set search_path=''
as $$
declare
 v_invoice public.purchase_supplier_invoices%rowtype;
 v_po public.purchase_orders%rowtype;
 v_existing uuid;
 v_existing_invoice uuid;
 v_payment_id uuid;
 v_balance bigint;
 v_new_paid bigint;
 v_adjustments bigint;
 v_reserved_pending bigint;
 v_ledger_paid bigint;
 v_normalized_reference text;
begin
 if (select auth.uid()) is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if p_idempotency_key is null then raise exception 'Idempotency key is required'; end if;
 if p_amount_paise is null or p_amount_paise<=0 then raise exception 'Payment amount must be greater than zero'; end if;
 if p_payment_method is null or p_payment_method not in ('upi','neft','rtgs','imps','cheque','cash','other') then raise exception 'Unsupported payment method'; end if;
 if p_payment_date is null or p_payment_date>current_date then raise exception 'Payment date must be today or earlier'; end if;
 if p_payment_method in ('upi','neft','rtgs','imps') and length(btrim(coalesce(p_reference_number,'')))=0 then raise exception 'Add the UPI reference or bank UTR number'; end if;
 select * into v_invoice from public.purchase_supplier_invoices where id=p_invoice_id for update;
 if not found then raise exception 'Supplier invoice not found'; end if;
 
 select * into v_po from public.purchase_orders where id=v_invoice.purchase_order_id;
 if not private.is_lokli_org_member(v_po.buyer_organization_id,'retailer')
   or not private.has_org_role(v_po.buyer_organization_id,array['owner','admin']::text[]) then
  raise exception 'Retailer owner or admin role required' using errcode='42501';
 end if;
 -- Return the original payment before mutable invoice, dispute, UTR or ledger checks.
 -- This keeps network retries idempotent after invoice state changes.
select id,invoice_id into v_existing,v_existing_invoice
 from public.purchase_supplier_invoice_payments where idempotency_key=p_idempotency_key;
 if v_existing is not null then
  if v_existing_invoice is distinct from v_invoice.id then raise exception 'Idempotency key has already been used for another invoice'; end if;
  return jsonb_build_object('payment_id',v_existing,'duplicate_request',true);
 end if;
select
  coalesce((select sum(p.amount_paise) from public.purchase_supplier_invoice_payments p where p.invoice_id=v_invoice.id),0)
  - coalesce((select sum(r.amount_paise) from public.purchase_supplier_invoice_payment_reversals r where r.invoice_id=v_invoice.id),0)
 into v_ledger_paid;
 if v_ledger_paid<>v_invoice.paid_amount_paise then raise exception 'Payment ledger mismatch: reconcile recorded payments before adding another payment'; end if;
 if v_invoice.reconciliation_status not in ('matched','accepted_with_variance') then raise exception 'Only reviewed supplier invoices can be paid'; end if;
 if p_payment_method in ('upi','neft','rtgs','imps') then
  v_normalized_reference:=pg_catalog.regexp_replace(upper(coalesce(p_reference_number,'')),'[^A-Z0-9]','','g');
  if length(v_normalized_reference)<6 then raise exception 'Enter a valid UPI reference or bank UTR (at least 6 letters or digits)'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
   v_po.buyer_organization_id::text||':'||v_po.supplier_organization_id::text||':'||v_normalized_reference,0
  ));
  if exists(
   select 1 from public.purchase_supplier_invoice_payments p
   join public.purchase_orders prior_po on prior_po.id=p.purchase_order_id
   where prior_po.buyer_organization_id=v_po.buyer_organization_id
    and prior_po.supplier_organization_id=v_po.supplier_organization_id
    and p.payment_method in ('upi','neft','rtgs','imps')
    and p.idempotency_key is distinct from p_idempotency_key
    and pg_catalog.regexp_replace(upper(coalesce(p.reference_number,'')),'[^A-Z0-9]','','g')=v_normalized_reference
  ) then raise exception 'This UPI reference or bank UTR is already recorded for this retailer-supplier account'; end if;
 end if;
 if exists(select 1 from public.supplier_invoice_disputes d where d.invoice_id=v_invoice.id and d.status in ('open','supplier_responded','credit_note_pending')) then
  raise exception 'Payment is locked while this supplier invoice has an open dispute or pending credit note';
 end if;
 
 select coalesce(sum(total_amount_paise),0) into v_adjustments
 from public.supplier_invoice_adjustment_notes where invoice_id=v_invoice.id and status='applied';
 select coalesce(sum(total_amount_paise),0) into v_reserved_pending
 from public.supplier_invoice_adjustment_notes where invoice_id=v_invoice.id and status='issued';
 v_balance:=v_invoice.invoice_total_paise-v_invoice.paid_amount_paise-v_adjustments-v_reserved_pending;
 if p_amount_paise>v_balance then raise exception 'Payment exceeds available balance after pending and accepted adjustment notes'; end if;
 insert into public.purchase_supplier_invoice_payments(
  invoice_id,purchase_order_id,amount_paise,payment_method,payment_date,reference_number,note,idempotency_key,recorded_by
 ) values (
  v_invoice.id,v_po.id,p_amount_paise,p_payment_method,p_payment_date,
  nullif(btrim(p_reference_number),''),left(coalesce(p_note,''),500),p_idempotency_key,(select auth.uid())
 ) returning id into v_payment_id;
 v_new_paid:=v_invoice.paid_amount_paise+p_amount_paise;
 update public.purchase_supplier_invoices set paid_amount_paise=v_new_paid,
  payment_status=case when v_new_paid+v_adjustments>=invoice_total_paise then 'paid' else 'partially_paid' end
 where id=v_invoice.id;
 return jsonb_build_object(
  'payment_id',v_payment_id,'paid_amount_paise',v_new_paid,
  'adjustments_paise',v_adjustments,'reserved_pending_adjustments_paise',v_reserved_pending,
  'outstanding_paise',v_invoice.invoice_total_paise-v_new_paid-v_adjustments,
  'available_for_payment_paise',v_invoice.invoice_total_paise-v_new_paid-v_adjustments-v_reserved_pending,
  'payment_status',case when v_new_paid+v_adjustments>=v_invoice.invoice_total_paise then 'paid' else 'partially_paid' end
 );
end;
$$;

create or replace function public.send_lokli_supplier_invoice_reminder(p_invoice_id uuid,p_note text default null)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare
 v_invoice public.purchase_supplier_invoices%rowtype;
 v_po public.purchase_orders%rowtype;
 v_balance bigint;
 v_adjustments bigint;
 v_reserved_pending bigint;
 v_count integer:=0;
 v_ledger_paid bigint;
 v_body text;
begin
 if (select auth.uid()) is null then raise exception 'Authentication required' using errcode='42501'; end if;
 select * into v_invoice from public.purchase_supplier_invoices where id=p_invoice_id for update;
 if not found then raise exception 'Supplier invoice not found'; end if;
 select
  coalesce((select sum(p.amount_paise) from public.purchase_supplier_invoice_payments p where p.invoice_id=v_invoice.id),0)
  - coalesce((select sum(r.amount_paise) from public.purchase_supplier_invoice_payment_reversals r where r.invoice_id=v_invoice.id),0)
 into v_ledger_paid;
 if v_ledger_paid<>v_invoice.paid_amount_paise then raise exception 'Payment ledger mismatch: reconcile recorded payments before sending a reminder'; end if;
 select * into v_po from public.purchase_orders where id=v_invoice.purchase_order_id;
 if not private.is_lokli_org_member(v_po.supplier_organization_id,'supplier')
   or not private.has_org_role(v_po.supplier_organization_id,array['owner','admin']::text[]) then
  raise exception 'Supplier owner or admin role required' using errcode='42501';
 end if;
 if v_invoice.reconciliation_status not in ('matched','accepted_with_variance') then raise exception 'Only reviewed supplier invoices can receive payment reminders'; end if;
 select coalesce(sum(n.total_amount_paise),0) into v_adjustments from public.supplier_invoice_adjustment_notes n where n.invoice_id=v_invoice.id and n.status='applied';
 select coalesce(sum(n.total_amount_paise),0) into v_reserved_pending from public.supplier_invoice_adjustment_notes n where n.invoice_id=v_invoice.id and n.status='issued';
 v_balance:=greatest(0,v_invoice.invoice_total_paise-v_invoice.paid_amount_paise-v_adjustments-v_reserved_pending);
 if v_balance<=0 then raise exception 'This invoice has no available balance after payments and adjustment notes'; end if;
 if v_invoice.due_date is null then raise exception 'Set a payment due date before sending a reminder'; end if;
 if v_invoice.due_date>current_date+7 then raise exception 'Reminders can be sent when payment is due within 7 days'; end if;
 v_body:='Invoice '||left(v_invoice.invoice_number,80)||' has an outstanding balance of ₹'||to_char(v_balance/100.0,'FM999G999G999G990D00')||'. Due date: '||v_invoice.due_date::text||
  case when nullif(btrim(coalesce(p_note,'')),'') is not null then '. Note: '||left(btrim(p_note),250) else '' end;
 insert into public.supplier_invoice_reminders(invoice_id,purchase_order_id,supplier_organization_id,buyer_organization_id,sender_user_id,recipient_user_id,title,body)
 select v_invoice.id,v_po.id,v_po.supplier_organization_id,v_po.buyer_organization_id,(select auth.uid()),m.user_id,'Supplier payment reminder',v_body
 from public.organization_memberships m
 where m.organization_id=v_po.buyer_organization_id and m.status='active' and m.role in ('owner','admin','manager')
  and not exists(select 1 from public.supplier_invoice_reminders r where r.invoice_id=v_invoice.id and r.recipient_user_id=m.user_id and r.created_at>now()-interval '24 hours')
 on conflict do nothing;
 get diagnostics v_count=row_count;
 if v_count=0 then raise exception 'A reminder was already sent in the last 24 hours, or no active retailer managers are available'; end if;
 return jsonb_build_object('invoice_id',v_invoice.id,'sent_to',v_count,'cooldown_hours',24,'available_balance_paise',v_balance);
end;
$$;

create or replace function private.record_lokli_supplier_invoice_payment_reversal(
 p_payment_id uuid,p_amount_paise bigint,p_reason text,p_reversal_reference_number text,p_idempotency_key uuid
)
returns jsonb language plpgsql volatile security definer set search_path=''
as $$
declare
 v_payment public.purchase_supplier_invoice_payments%rowtype;
 v_invoice public.purchase_supplier_invoices%rowtype;
 v_po public.purchase_orders%rowtype;
 v_existing uuid;
 v_existing_payment uuid;
 v_reversed bigint;
 v_net_paid bigint;
 v_new_paid bigint;
 v_adjustments bigint;
 v_reversal_id uuid;
begin
 if (select auth.uid()) is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if p_idempotency_key is null then raise exception 'Idempotency key is required'; end if;
 if p_amount_paise is null or p_amount_paise<=0 then raise exception 'Reversal amount must be greater than zero'; end if;
 if length(btrim(coalesce(p_reason,'')))<5 or length(btrim(p_reason))>500 then raise exception 'Provide a reversal reason between 5 and 500 characters'; end if;
 select * into v_payment from public.purchase_supplier_invoice_payments where id=p_payment_id for update;
 if not found then raise exception 'Supplier payment not found'; end if;
 select * into v_invoice from public.purchase_supplier_invoices where id=v_payment.invoice_id for update;
 select * into v_po from public.purchase_orders where id=v_payment.purchase_order_id;
 if not private.is_lokli_org_member(v_po.buyer_organization_id,'retailer')
   or not private.has_org_role(v_po.buyer_organization_id,array['owner','admin']::text[]) then
  raise exception 'Retailer owner or admin role required to reverse a supplier payment' using errcode='42501';
 end if;
 select id,payment_id into v_existing,v_existing_payment
 from public.purchase_supplier_invoice_payment_reversals where idempotency_key=p_idempotency_key;
 if v_existing is not null then
  if v_existing_payment is distinct from p_payment_id then raise exception 'Idempotency key has already been used for another payment'; end if;
  return jsonb_build_object('reversal_id',v_existing,'duplicate_request',true);
 end if;
 select coalesce(sum(p.amount_paise),0)-coalesce((
  select sum(r.amount_paise) from public.purchase_supplier_invoice_payment_reversals r where r.invoice_id=v_invoice.id
 ),0) into v_net_paid
 from public.purchase_supplier_invoice_payments p where p.invoice_id=v_invoice.id;
 if v_net_paid<>v_invoice.paid_amount_paise then
  raise exception 'Payment ledger mismatch: reconcile recorded payments before reversing a payment';
 end if;
 select coalesce(sum(amount_paise),0) into v_reversed
 from public.purchase_supplier_invoice_payment_reversals where payment_id=v_payment.id;
 if p_amount_paise>v_payment.amount_paise-v_reversed then
  raise exception 'Reversal exceeds the unreversed amount of this payment';
 end if;
 select coalesce(sum(total_amount_paise),0) into v_adjustments
 from public.supplier_invoice_adjustment_notes where invoice_id=v_invoice.id and status='applied';
 insert into public.purchase_supplier_invoice_payment_reversals(
  payment_id,invoice_id,purchase_order_id,amount_paise,reason,reversal_reference_number,idempotency_key,reversed_by
 ) values (
  v_payment.id,v_invoice.id,v_po.id,p_amount_paise,left(btrim(p_reason),500),
  nullif(btrim(p_reversal_reference_number),''),p_idempotency_key,(select auth.uid())
 ) returning id into v_reversal_id;
 v_new_paid:=v_invoice.paid_amount_paise-p_amount_paise;
 update public.purchase_supplier_invoices set
  paid_amount_paise=v_new_paid,
  payment_status=case when v_new_paid+v_adjustments>=invoice_total_paise then 'paid'
   when v_new_paid>0 then 'partially_paid' else 'unpaid' end
 where id=v_invoice.id;
 return jsonb_build_object('reversal_id',v_reversal_id,'payment_id',v_payment.id,
  'reversed_amount_paise',p_amount_paise,'paid_amount_paise',v_new_paid,
  'outstanding_paise',v_invoice.invoice_total_paise-v_new_paid-v_adjustments);
end;
$$;

create or replace function public.record_lokli_supplier_invoice_payment_reversal(
 p_payment_id uuid,p_amount_paise bigint,p_reason text,p_reversal_reference_number text,p_idempotency_key uuid
)
returns jsonb language sql volatile security invoker set search_path=''
as $$ select private.record_lokli_supplier_invoice_payment_reversal(
 p_payment_id,p_amount_paise,p_reason,p_reversal_reference_number,p_idempotency_key
); $$;
revoke all on function private.record_lokli_supplier_invoice_payment_reversal(uuid,bigint,text,text,uuid) from public,anon,authenticated;
grant execute on function private.record_lokli_supplier_invoice_payment_reversal(uuid,bigint,text,text,uuid) to authenticated;
revoke all on function public.record_lokli_supplier_invoice_payment_reversal(uuid,bigint,text,text,uuid) from public,anon;
grant execute on function public.record_lokli_supplier_invoice_payment_reversal(uuid,bigint,text,text,uuid) to authenticated;

commit;
