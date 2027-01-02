begin;

-- Supplier invoice financial mutations are restricted to retailer owners/admins.
create or replace function private.set_lokli_supplier_invoice_due_date(p_invoice_id uuid,p_due_date date)
returns jsonb language plpgsql volatile security definer set search_path=''
as $$
declare v_invoice public.purchase_supplier_invoices%rowtype; v_po public.purchase_orders%rowtype;
begin
 if (select auth.uid()) is null then raise exception 'Authentication required' using errcode='42501'; end if;
 select * into v_invoice from public.purchase_supplier_invoices where id=p_invoice_id for update;
 if not found then raise exception 'Supplier invoice not found'; end if;
 select * into v_po from public.purchase_orders where id=v_invoice.purchase_order_id;
 if not private.is_lokli_org_member(v_po.buyer_organization_id,'retailer')
   or not private.has_org_role(v_po.buyer_organization_id,array['owner','admin']::text[]) then
  raise exception 'Retailer owner or admin role required' using errcode='42501';
 end if;
 if v_invoice.reconciliation_status not in ('matched','accepted_with_variance') then
  raise exception 'Review or accept the invoice before setting its payment due date';
 end if;
 if p_due_date is null then raise exception 'Payment due date is required'; end if;
 update public.purchase_supplier_invoices set due_date=p_due_date where id=v_invoice.id;
 return jsonb_build_object('invoice_id',v_invoice.id,'due_date',p_due_date);
end;
$$;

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

-- Payment reminders use the same adjustment-aware available balance and role gate.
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
 v_body text;
begin
 if (select auth.uid()) is null then raise exception 'Authentication required' using errcode='42501'; end if;
 select * into v_invoice from public.purchase_supplier_invoices where id=p_invoice_id for update;
 if not found then raise exception 'Supplier invoice not found'; end if;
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

revoke all on function private.set_lokli_supplier_invoice_due_date(uuid,date) from public,anon,authenticated;
grant execute on function private.set_lokli_supplier_invoice_due_date(uuid,date) to authenticated;
revoke all on function private.record_lokli_supplier_invoice_payment(uuid,bigint,text,date,text,text,uuid) from public,anon,authenticated;
grant execute on function private.record_lokli_supplier_invoice_payment(uuid,bigint,text,date,text,text,uuid) to authenticated;
revoke all on function public.set_lokli_supplier_invoice_due_date(uuid,date) from public,anon;
grant execute on function public.set_lokli_supplier_invoice_due_date(uuid,date) to authenticated;
revoke all on function public.record_lokli_supplier_invoice_payment(uuid,bigint,text,date,text,text,uuid) from public,anon;
grant execute on function public.record_lokli_supplier_invoice_payment(uuid,bigint,text,date,text,text,uuid) to authenticated;
revoke all on function public.send_lokli_supplier_invoice_reminder(uuid,text) from public,anon;
grant execute on function public.send_lokli_supplier_invoice_reminder(uuid,text) to authenticated;

commit;
