begin;

-- The legacy adjustment-note creator is also the guarded base used by the
-- SKU-wise v2 creator, so enforce authority here for every creation path.
create or replace function private.create_lokli_supplier_adjustment_note(
 p_invoice_id uuid,p_note_type text,p_note_number text,p_note_date date,p_reason text,p_document_reference text,
 p_taxable_amount_paise bigint,p_cgst_paise bigint,p_sgst_paise bigint,p_igst_paise bigint,p_cess_paise bigint,p_round_off_paise bigint
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_inv public.purchase_supplier_invoices%rowtype; v_po public.purchase_orders%rowtype; v_id uuid; v_total bigint; v_applied bigint; v_pending bigint;
begin
 if (select auth.uid()) is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if p_note_type not in ('credit_note','debit_note') then raise exception 'Choose credit note or debit note'; end if;
 if length(btrim(coalesce(p_note_number,'')))=0 or length(btrim(coalesce(p_reason,'')))<5 then raise exception 'Note number and a clear reason are required'; end if;
 if p_note_date is null or p_note_date>current_date then raise exception 'Note date must be today or earlier'; end if;
 if least(coalesce(p_taxable_amount_paise,0),coalesce(p_cgst_paise,0),coalesce(p_sgst_paise,0),coalesce(p_igst_paise,0),coalesce(p_cess_paise,0))<0 then raise exception 'Tax values cannot be negative'; end if;
 if coalesce(p_round_off_paise,0)<-100 or coalesce(p_round_off_paise,0)>100 then raise exception 'Round-off must be within ₹1'; end if;
 if (coalesce(p_cgst_paise,0)>0 or coalesce(p_sgst_paise,0)>0) and coalesce(p_igst_paise,0)>0 then raise exception 'Use either CGST/SGST or IGST, not both'; end if;
 v_total:=coalesce(p_taxable_amount_paise,0)+coalesce(p_cgst_paise,0)+coalesce(p_sgst_paise,0)+coalesce(p_igst_paise,0)+coalesce(p_cess_paise,0)+coalesce(p_round_off_paise,0);
 if v_total<=0 then raise exception 'Adjustment note total must be greater than zero'; end if;
 select * into v_inv from public.purchase_supplier_invoices where id=p_invoice_id for update;
 if not found then raise exception 'Supplier invoice not found'; end if;
 select * into v_po from public.purchase_orders where id=v_inv.purchase_order_id;
 if p_note_type='credit_note' then
  if not private.is_lokli_org_member(v_po.supplier_organization_id,'supplier')
   or not private.has_org_role(v_po.supplier_organization_id,array['owner','admin']::text[]) then
   raise exception 'Supplier owner or admin role required to issue a credit note' using errcode='42501';
  end if;
 else
  if not private.is_lokli_org_member(v_po.buyer_organization_id,'retailer')
   or not private.has_org_role(v_po.buyer_organization_id,array['owner','admin']::text[]) then
   raise exception 'Retailer owner or admin role required to issue a debit note' using errcode='42501';
  end if;
 end if;
 if v_inv.reconciliation_status not in ('matched','accepted_with_variance','disputed') then raise exception 'Invoice must be reviewed before an adjustment note is issued'; end if;
 select coalesce(sum(total_amount_paise),0) into v_applied from public.supplier_invoice_adjustment_notes where invoice_id=v_inv.id and status='applied';
  select coalesce(sum(total_amount_paise),0) into v_pending from public.supplier_invoice_adjustment_notes where invoice_id=v_inv.id and status='issued';
 if v_total>v_inv.invoice_total_paise-v_inv.paid_amount_paise-v_applied-v_pending then raise exception 'Adjustment exceeds available invoice balance after existing pending and applied notes'; end if;
 insert into public.supplier_invoice_adjustment_notes(invoice_id,purchase_order_id,supplier_organization_id,buyer_organization_id,note_type,note_number,note_date,reason,document_reference,taxable_amount_paise,cgst_paise,sgst_paise,igst_paise,cess_paise,round_off_paise,issued_by)
 values(v_inv.id,v_inv.purchase_order_id,v_po.supplier_organization_id,v_po.buyer_organization_id,p_note_type,left(btrim(p_note_number),80),p_note_date,left(btrim(p_reason),2000),nullif(left(btrim(coalesce(p_document_reference,'')),120),''),coalesce(p_taxable_amount_paise,0),coalesce(p_cgst_paise,0),coalesce(p_sgst_paise,0),coalesce(p_igst_paise,0),coalesce(p_cess_paise,0),coalesce(p_round_off_paise,0),(select auth.uid()))
 returning id into v_id;
 return jsonb_build_object('note_id',v_id,'status','issued','total_amount_paise',v_total);
end;
$$;

-- Acknowledge/reject is a financial acceptance decision: only the receiving
-- party's owner/admin may apply or reject a note.
create or replace function private.respond_lokli_supplier_adjustment_note(p_note_id uuid,p_accept boolean,p_response_note text default null)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v public.supplier_invoice_adjustment_notes%rowtype; v_inv public.purchase_supplier_invoices%rowtype; v_applied bigint; v_pending bigint;
begin
 if (select auth.uid()) is null then raise exception 'Authentication required' using errcode='42501'; end if;
 select * into v from public.supplier_invoice_adjustment_notes where id=p_note_id for update;
 if not found then raise exception 'Adjustment note not found'; end if;
 select * into v_inv from public.purchase_supplier_invoices where id=v.invoice_id for update;
 if v.status<>'issued' then raise exception 'This adjustment note has already been responded to'; end if;
 if v.note_type='credit_note' then
  if not private.is_lokli_org_member(v.buyer_organization_id,'retailer')
   or not private.has_org_role(v.buyer_organization_id,array['owner','admin']::text[]) then
   raise exception 'Retailer owner or admin role required to acknowledge supplier credit note' using errcode='42501';
  end if;
 else
  if not private.is_lokli_org_member(v.supplier_organization_id,'supplier')
   or not private.has_org_role(v.supplier_organization_id,array['owner','admin']::text[]) then
   raise exception 'Supplier owner or admin role required to acknowledge retailer debit note' using errcode='42501';
  end if;
 end if;
 if p_accept then
  if exists(select 1 from public.supplier_invoice_adjustment_note_items current_line
   join public.purchase_supplier_invoice_items ii on ii.id=current_line.invoice_item_id
   where current_line.adjustment_note_id=v.id and current_line.adjustment_quantity>ii.invoiced_quantity-coalesce((
    select sum(prior_line.adjustment_quantity) from public.supplier_invoice_adjustment_note_items prior_line
    join public.supplier_invoice_adjustment_notes prior_note on prior_note.id=prior_line.adjustment_note_id
    where prior_line.invoice_item_id=current_line.invoice_item_id and prior_note.id<>v.id and prior_note.status='applied'),0))
   then raise exception 'SKU adjustment quantity is no longer available; reconcile the invoice lines first'; end if;
  select coalesce(sum(total_amount_paise),0) into v_applied from public.supplier_invoice_adjustment_notes where invoice_id=v.invoice_id and status='applied';
   select coalesce(sum(total_amount_paise),0) into v_pending from public.supplier_invoice_adjustment_notes where invoice_id=v.invoice_id and status='issued' and id<>v.id;
  if v.total_amount_paise>v_inv.invoice_total_paise-v_inv.paid_amount_paise-v_applied-v_pending then raise exception 'Invoice balance changed; this note now exceeds the available balance after other pending notes'; end if;
  update public.supplier_invoice_adjustment_notes set status='applied',responded_by=(select auth.uid()),responded_at=now(),response_note=left(coalesce(p_response_note,''),1000),applied_by=(select auth.uid()),applied_at=now(),updated_at=now() where id=v.id;
  update public.supplier_invoice_disputes set status='resolved_credit_note',resolution_note=left('Adjustment note applied: '||v.note_number,1000),resolved_by=(select auth.uid()),resolved_at=now(),updated_at=now() where invoice_id=v.invoice_id and status in ('open','supplier_responded','credit_note_pending');
  update public.purchase_supplier_invoices set reconciliation_status=case when reconciliation_status='disputed' then 'accepted_with_variance' else reconciliation_status end,
   review_note=case when reconciliation_status='disputed' then left('Dispute resolved through adjustment note '||v.note_number,1000) else review_note end,
   payment_status=case when paid_amount_paise+v_applied+v.total_amount_paise>=invoice_total_paise then 'paid' when paid_amount_paise>0 or v_applied+v.total_amount_paise>0 then 'partially_paid' else 'unpaid' end where id=v.invoice_id;
  return jsonb_build_object('note_id',v.id,'status','applied','adjustment_paise',v.total_amount_paise,'outstanding_paise',v_inv.invoice_total_paise-v_inv.paid_amount_paise-v_applied-v.total_amount_paise);
 else
  update public.supplier_invoice_adjustment_notes set status='rejected',responded_by=(select auth.uid()),responded_at=now(),response_note=left(coalesce(p_response_note,''),1000),updated_at=now() where id=v.id;
  return jsonb_build_object('note_id',v.id,'status','rejected');
 end if;
end;
$$;

revoke all on function private.create_lokli_supplier_adjustment_note(uuid,text,text,date,text,text,bigint,bigint,bigint,bigint,bigint,bigint) from public,anon,authenticated;
revoke all on function private.respond_lokli_supplier_adjustment_note(uuid,boolean,text) from public,anon,authenticated;
grant execute on function private.create_lokli_supplier_adjustment_note(uuid,text,text,date,text,text,bigint,bigint,bigint,bigint,bigint,bigint) to authenticated;
grant execute on function private.respond_lokli_supplier_adjustment_note(uuid,boolean,text) to authenticated;

commit;
