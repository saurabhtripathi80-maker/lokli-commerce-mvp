create or replace function private.enforce_lokli_adjustment_note_reserved_balance()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invoice public.purchase_supplier_invoices%rowtype;
  v_reserved bigint;
begin
  select * into v_invoice
  from public.purchase_supplier_invoices
  where id = new.invoice_id
  for update;

  if not found then
    raise exception 'Supplier invoice not found';
  end if;

  select coalesce(sum(n.total_amount_paise), 0)
  into v_reserved
  from public.supplier_invoice_adjustment_notes n
  where n.invoice_id = new.invoice_id
    and n.status in ('issued', 'applied')
    and n.id is distinct from new.id;

  v_reserved := v_reserved + new.total_amount_paise;

  if v_reserved > v_invoice.invoice_total_paise - v_invoice.paid_amount_paise then
    raise exception 'Pending and applied adjustment notes exceed the current unpaid invoice balance';
  end if;

  return new;
end;
$$;

revoke all on function private.enforce_lokli_adjustment_note_reserved_balance() from public, anon, authenticated;

drop trigger if exists supplier_adjustment_note_reserved_balance on public.supplier_invoice_adjustment_notes;
create trigger supplier_adjustment_note_reserved_balance
before insert or update of total_amount_paise, status
on public.supplier_invoice_adjustment_notes
for each row
when (new.status in ('issued', 'applied'))
execute function private.enforce_lokli_adjustment_note_reserved_balance();

create or replace function private.record_lokli_supplier_invoice_payment(
 p_invoice_id uuid,p_amount_paise bigint,p_payment_method text,p_payment_date date,
 p_reference_number text,p_note text,p_idempotency_key uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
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
 if not private.is_lokli_org_member(v_po.buyer_organization_id,'retailer') then raise exception 'Buying retailer organisation access required' using errcode='42501'; end if;
 if v_invoice.reconciliation_status not in ('matched','accepted_with_variance') then raise exception 'Only reviewed supplier invoices can be paid'; end if;
 if exists(select 1 from public.supplier_invoice_disputes d where d.invoice_id=v_invoice.id and d.status in ('open','supplier_responded','credit_note_pending')) then
  raise exception 'Payment is locked while this supplier invoice has an open dispute or pending credit note';
 end if;

 select id,invoice_id into v_existing,v_existing_invoice
 from public.purchase_supplier_invoice_payments where idempotency_key=p_idempotency_key;
 if v_existing is not null then
  if v_existing_invoice is distinct from v_invoice.id then raise exception 'Idempotency key has already been used for another invoice'; end if;
  return jsonb_build_object('payment_id',v_existing,'duplicate_request',true);
 end if;

 select coalesce(sum(total_amount_paise),0) into v_adjustments
 from public.supplier_invoice_adjustment_notes where invoice_id=v_invoice.id and status='applied';
 select coalesce(sum(total_amount_paise),0) into v_reserved_pending
 from public.supplier_invoice_adjustment_notes where invoice_id=v_invoice.id and status='issued';

 v_balance:=v_invoice.invoice_total_paise-v_invoice.paid_amount_paise-v_adjustments-v_reserved_pending;
 if p_amount_paise>v_balance then
  raise exception 'Payment exceeds available balance after pending and accepted adjustment notes';
 end if;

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

revoke all on function private.record_lokli_supplier_invoice_payment(uuid,bigint,text,date,text,text,uuid) from public,anon,authenticated;
grant execute on function private.record_lokli_supplier_invoice_payment(uuid,bigint,text,date,text,text,uuid) to authenticated;
