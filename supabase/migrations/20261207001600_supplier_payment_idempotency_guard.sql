create or replace function private.record_lokli_supplier_invoice_payment(
  p_invoice_id uuid,p_amount_paise bigint,p_payment_method text,p_payment_date date,
  p_reference_number text,p_note text,p_idempotency_key uuid
) returns jsonb language plpgsql volatile security definer set search_path=''
as $$
declare
  v_invoice public.purchase_supplier_invoices%rowtype;
  v_po public.purchase_orders%rowtype;
  v_existing uuid;
  v_existing_invoice uuid;
  v_payment_id uuid;
  v_balance bigint;
  v_new_paid bigint;
begin
  if (select auth.uid()) is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if p_idempotency_key is null then raise exception 'Idempotency key is required'; end if;
  if p_amount_paise is null or p_amount_paise<=0 then raise exception 'Payment amount must be greater than zero'; end if;
  if p_payment_method is null or p_payment_method not in ('upi','neft','rtgs','imps','cheque','cash','other') then raise exception 'Unsupported payment method'; end if;
  if p_payment_date is null or p_payment_date>current_date then raise exception 'Payment date must be today or earlier'; end if;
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
  select id,invoice_id into v_existing,v_existing_invoice
    from public.purchase_supplier_invoice_payments where idempotency_key=p_idempotency_key;
  if v_existing is not null then
    if v_existing_invoice is distinct from v_invoice.id then raise exception 'Idempotency key has already been used for another invoice'; end if;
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
    'payment_status',case when v_new_paid=invoice_total_paise then 'paid' else 'partially_paid' end);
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
