-- Reserve invoice value for all outstanding adjustment notes before another note can be issued.
-- The invoice row lock serializes concurrent note issuance for the same invoice.
CREATE OR REPLACE FUNCTION private.create_lokli_supplier_adjustment_note(
  p_invoice_id uuid,
  p_note_type text,
  p_note_number text,
  p_note_date date,
  p_reason text,
  p_document_reference text,
  p_taxable_amount_paise bigint,
  p_cgst_paise bigint,
  p_sgst_paise bigint,
  p_igst_paise bigint,
  p_cess_paise bigint,
  p_round_off_paise bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
declare
  v_inv public.purchase_supplier_invoices%rowtype;
  v_po public.purchase_orders%rowtype;
  v_id uuid;
  v_total bigint;
  v_applied bigint;
  v_pending bigint;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required' using errcode='42501';
  end if;

  if p_note_type not in ('credit_note','debit_note') then
    raise exception 'Choose credit note or debit note';
  end if;

  if length(btrim(coalesce(p_note_number,'')))=0 or length(btrim(coalesce(p_reason,'')))<5 then
    raise exception 'Note number and a clear reason are required';
  end if;

  if p_note_date is null or p_note_date>current_date then
    raise exception 'Note date must be today or earlier';
  end if;

  if least(coalesce(p_taxable_amount_paise,0),coalesce(p_cgst_paise,0),coalesce(p_sgst_paise,0),coalesce(p_igst_paise,0),coalesce(p_cess_paise,0))<0 then
    raise exception 'Tax values cannot be negative';
  end if;

  if coalesce(p_round_off_paise,0)<-100 or coalesce(p_round_off_paise,0)>100 then
    raise exception 'Round-off must be within ₹1';
  end if;

  if (coalesce(p_cgst_paise,0)>0 or coalesce(p_sgst_paise,0)>0) and coalesce(p_igst_paise,0)>0 then
    raise exception 'Use either CGST/SGST or IGST, not both';
  end if;

  v_total:=coalesce(p_taxable_amount_paise,0)+coalesce(p_cgst_paise,0)+coalesce(p_sgst_paise,0)+coalesce(p_igst_paise,0)+coalesce(p_cess_paise,0)+coalesce(p_round_off_paise,0);
  if v_total<=0 then
    raise exception 'Adjustment note total must be greater than zero';
  end if;

  select * into v_inv
  from public.purchase_supplier_invoices
  where id=p_invoice_id
  for update;

  if not found then
    raise exception 'Supplier invoice not found';
  end if;

  select * into v_po
  from public.purchase_orders
  where id=v_inv.purchase_order_id;

  if p_note_type='credit_note'
     and not private.is_lokli_org_member(v_po.supplier_organization_id,'supplier') then
    raise exception 'Only the linked supplier can issue a credit note' using errcode='42501';
  end if;

  if p_note_type='debit_note'
     and not private.is_lokli_org_member(v_po.buyer_organization_id,'retailer') then
    raise exception 'Only the buying retailer can issue a debit note' using errcode='42501';
  end if;

  if v_inv.reconciliation_status not in ('matched','accepted_with_variance','disputed') then
    raise exception 'Invoice must be reviewed before an adjustment note is issued';
  end if;

  select coalesce(sum(total_amount_paise),0)
  into v_applied
  from public.supplier_invoice_adjustment_notes
  where invoice_id=v_inv.id and status='applied';

  select coalesce(sum(total_amount_paise),0)
  into v_pending
  from public.supplier_invoice_adjustment_notes
  where invoice_id=v_inv.id and status='issued';

  if v_total>v_inv.invoice_total_paise-v_inv.paid_amount_paise-v_applied-v_pending then
    raise exception 'Adjustment exceeds available invoice balance after existing pending and applied notes';
  end if;

  insert into public.supplier_invoice_adjustment_notes(
    invoice_id,purchase_order_id,supplier_organization_id,buyer_organization_id,
    note_type,note_number,note_date,reason,document_reference,
    taxable_amount_paise,cgst_paise,sgst_paise,igst_paise,cess_paise,
    round_off_paise,issued_by
  )
  values(
    v_inv.id,v_inv.purchase_order_id,v_po.supplier_organization_id,v_po.buyer_organization_id,
    p_note_type,left(btrim(p_note_number),80),p_note_date,left(btrim(p_reason),2000),
    nullif(left(btrim(coalesce(p_document_reference,'')),120),''),
    coalesce(p_taxable_amount_paise,0),coalesce(p_cgst_paise,0),coalesce(p_sgst_paise,0),
    coalesce(p_igst_paise,0),coalesce(p_cess_paise,0),coalesce(p_round_off_paise,0),
    (select auth.uid())
  )
  returning id into v_id;

  return jsonb_build_object('note_id',v_id,'status','issued','total_amount_paise',v_total);
end
$function$;

REVOKE ALL ON FUNCTION private.create_lokli_supplier_adjustment_note(uuid,text,text,date,text,text,bigint,bigint,bigint,bigint,bigint,bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.create_lokli_supplier_adjustment_note(uuid,text,text,date,text,text,bigint,bigint,bigint,bigint,bigint,bigint) TO authenticated;
