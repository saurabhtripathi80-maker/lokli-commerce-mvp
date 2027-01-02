begin;

-- A retry is idempotent only when the actor and complete reversal payload match.
create or replace function private.record_lokli_supplier_invoice_payment_reversal(
  p_payment_id uuid,
  p_amount_paise bigint,
  p_reason text,
  p_reversal_reference_number text,
  p_idempotency_key uuid
)
returns jsonb
language plpgsql
volatile
security definer
set search_path=''
as $function$
declare
  v_payment public.purchase_supplier_invoice_payments%rowtype;
  v_invoice public.purchase_supplier_invoices%rowtype;
  v_po public.purchase_orders%rowtype;
  v_existing public.purchase_supplier_invoice_payment_reversals%rowtype;
  v_reversed bigint;
  v_net_paid bigint;
  v_new_paid bigint;
  v_adjustments bigint;
  v_reversal_id uuid;
begin
  if (select auth.uid()) is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if p_idempotency_key is null then raise exception 'Idempotency key is required'; end if;
  if p_amount_paise is null or p_amount_paise<=0 then raise exception 'Reversal amount must be greater than zero'; end if;
  if length(btrim(coalesce(p_reason,'')))<5 or length(btrim(p_reason))>500 then
    raise exception 'Provide a reversal reason between 5 and 500 characters';
  end if;

  select * into v_payment
  from public.purchase_supplier_invoice_payments
  where id=p_payment_id
  for update;
  if not found then raise exception 'Supplier payment not found'; end if;

  select * into v_invoice
  from public.purchase_supplier_invoices
  where id=v_payment.invoice_id
  for update;
  select * into v_po
  from public.purchase_orders
  where id=v_payment.purchase_order_id;

  if not private.is_lokli_org_member(v_po.buyer_organization_id,'retailer')
     or not private.has_org_role(v_po.buyer_organization_id,array['owner','admin']::text[]) then
    raise exception 'Retailer owner or admin role required to reverse a supplier payment' using errcode='42501';
  end if;

  select * into v_existing
  from public.purchase_supplier_invoice_payment_reversals
  where idempotency_key=p_idempotency_key;
  if v_existing.id is not null then
    if v_existing.payment_id is distinct from p_payment_id
       or v_existing.invoice_id is distinct from v_invoice.id
       or v_existing.amount_paise is distinct from p_amount_paise
       or v_existing.reason is distinct from left(btrim(p_reason),500)
       or v_existing.reversal_reference_number is distinct from nullif(btrim(p_reversal_reference_number),'')
       or v_existing.reversed_by is distinct from (select auth.uid()) then
      raise exception 'Idempotency key was already used with a different supplier payment reversal payload';
    end if;
    return jsonb_build_object('reversal_id',v_existing.id,'duplicate_request',true);
  end if;

  select coalesce(sum(p.amount_paise),0)-coalesce((
    select sum(r.amount_paise)
    from public.purchase_supplier_invoice_payment_reversals r
    where r.invoice_id=v_invoice.id
  ),0)
  into v_net_paid
  from public.purchase_supplier_invoice_payments p
  where p.invoice_id=v_invoice.id;
  if v_net_paid<>v_invoice.paid_amount_paise then
    raise exception 'Payment ledger mismatch: reconcile recorded payments before reversing a payment';
  end if;

  select coalesce(sum(amount_paise),0)
  into v_reversed
  from public.purchase_supplier_invoice_payment_reversals
  where payment_id=v_payment.id;
  if p_amount_paise>v_payment.amount_paise-v_reversed then
    raise exception 'Reversal exceeds the unreversed amount of this payment';
  end if;

  select coalesce(sum(total_amount_paise),0)
  into v_adjustments
  from public.supplier_invoice_adjustment_notes
  where invoice_id=v_invoice.id and status='applied';

  insert into public.purchase_supplier_invoice_payment_reversals(
    payment_id,invoice_id,purchase_order_id,amount_paise,reason,
    reversal_reference_number,idempotency_key,reversed_by
  ) values (
    v_payment.id,v_invoice.id,v_po.id,p_amount_paise,left(btrim(p_reason),500),
    nullif(btrim(p_reversal_reference_number),''),p_idempotency_key,(select auth.uid())
  ) returning id into v_reversal_id;

  v_new_paid:=v_invoice.paid_amount_paise-p_amount_paise;
  update public.purchase_supplier_invoices
  set paid_amount_paise=v_new_paid,
      payment_status=case
        when v_new_paid+v_adjustments>=invoice_total_paise then 'paid'
        when v_new_paid>0 then 'partially_paid'
        else 'unpaid'
      end
  where id=v_invoice.id;

  return jsonb_build_object(
    'reversal_id',v_reversal_id,
    'payment_id',v_payment.id,
    'reversed_amount_paise',p_amount_paise,
    'paid_amount_paise',v_new_paid,
    'outstanding_paise',v_invoice.invoice_total_paise-v_new_paid-v_adjustments
  );
end;
$function$;

commit;
