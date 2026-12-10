create or replace function private.respond_lokli_supplier_adjustment_note(p_note_id uuid,p_accept boolean,p_response_note text default null)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v public.supplier_invoice_adjustment_notes%rowtype; v_inv public.purchase_supplier_invoices%rowtype; v_applied bigint;
begin
 if (select auth.uid()) is null then raise exception 'Authentication required' using errcode='42501'; end if;
 select * into v from public.supplier_invoice_adjustment_notes where id=p_note_id for update;
 if not found then raise exception 'Adjustment note not found'; end if;
 select * into v_inv from public.purchase_supplier_invoices where id=v.invoice_id for update;
 if v.status<>'issued' then raise exception 'This adjustment note has already been responded to'; end if;
 if v.note_type='credit_note' and not private.is_lokli_org_member(v.buyer_organization_id,'retailer') then raise exception 'Only the buying retailer can acknowledge this supplier credit note' using errcode='42501'; end if;
 if v.note_type='debit_note' and not private.is_lokli_org_member(v.supplier_organization_id,'supplier') then raise exception 'Only the linked supplier can acknowledge this retailer debit note' using errcode='42501'; end if;
 if p_accept then
   select coalesce(sum(total_amount_paise),0) into v_applied from public.supplier_invoice_adjustment_notes where invoice_id=v.invoice_id and status='applied';
   if v.total_amount_paise>v_inv.invoice_total_paise-v_inv.paid_amount_paise-v_applied then raise exception 'Invoice balance changed; this note now exceeds the unpaid balance'; end if;
   update public.supplier_invoice_adjustment_notes set status='applied',responded_by=(select auth.uid()),responded_at=now(),response_note=left(coalesce(p_response_note,''),1000),applied_by=(select auth.uid()),applied_at=now(),updated_at=now() where id=v.id;
   update public.supplier_invoice_disputes set status='resolved_credit_note',resolution_note=left('Adjustment note applied: '||v.note_number,1000),resolved_by=(select auth.uid()),resolved_at=now(),updated_at=now()
     where invoice_id=v.invoice_id and status in ('open','supplier_responded','credit_note_pending');
   update public.purchase_supplier_invoices set
     reconciliation_status=case when reconciliation_status='disputed' then 'accepted_with_variance' else reconciliation_status end,
     review_note=case when reconciliation_status='disputed' then left('Dispute resolved through adjustment note '||v.note_number,1000) else review_note end,
     payment_status=case when paid_amount_paise+v_applied+v.total_amount_paise>=invoice_total_paise then 'paid'
       when paid_amount_paise>0 or v_applied+v.total_amount_paise>0 then 'partially_paid' else 'unpaid' end
   where id=v.invoice_id;
   return jsonb_build_object('note_id',v.id,'status','applied','adjustment_paise',v.total_amount_paise,'outstanding_paise',v_inv.invoice_total_paise-v_inv.paid_amount_paise-v_applied-v.total_amount_paise);
 else
   update public.supplier_invoice_adjustment_notes set status='rejected',responded_by=(select auth.uid()),responded_at=now(),response_note=left(coalesce(p_response_note,''),1000),updated_at=now() where id=v.id;
   return jsonb_build_object('note_id',v.id,'status','rejected');
 end if;
end $$;
revoke all on function private.respond_lokli_supplier_adjustment_note(uuid,boolean,text) from public,anon,authenticated;
grant execute on function private.respond_lokli_supplier_adjustment_note(uuid,boolean,text) to authenticated;