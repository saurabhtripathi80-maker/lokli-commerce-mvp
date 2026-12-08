-- Supplier credit/debit note register with immutable accounting application.
create table if not exists public.supplier_invoice_adjustment_notes (
 id uuid primary key default gen_random_uuid(),
 invoice_id uuid not null references public.purchase_supplier_invoices(id) on delete restrict,
 purchase_order_id uuid not null references public.purchase_orders(id) on delete restrict,
 supplier_organization_id uuid not null references public.organizations(id) on delete restrict,
 buyer_organization_id uuid not null references public.organizations(id) on delete restrict,
 note_type text not null check(note_type in ('credit_note','debit_note')),
 note_number text not null check(length(btrim(note_number)) between 1 and 80),
 note_date date not null,
 reason text not null check(length(btrim(reason)) between 5 and 2000),
 document_reference text,
 taxable_amount_paise bigint not null default 0 check(taxable_amount_paise>=0),
 cgst_paise bigint not null default 0 check(cgst_paise>=0),
 sgst_paise bigint not null default 0 check(sgst_paise>=0),
 igst_paise bigint not null default 0 check(igst_paise>=0),
 cess_paise bigint not null default 0 check(cess_paise>=0),
 round_off_paise bigint not null default 0,
 total_amount_paise bigint generated always as (taxable_amount_paise+cgst_paise+sgst_paise+igst_paise+cess_paise+round_off_paise) stored,
 status text not null default 'issued' check(status in ('issued','accepted','rejected','applied')),
 issued_by uuid not null references auth.users(id),
 responded_by uuid references auth.users(id),
 responded_at timestamptz,
 response_note text,
 applied_by uuid references auth.users(id),
 applied_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(supplier_organization_id,note_type,note_number),
 check(total_amount_paise>0),
 check(not (cgst_paise>0 or sgst_paise>0) or igst_paise=0),
 check(not (igst_paise>0) or (cgst_paise=0 and sgst_paise=0))
);
create index if not exists supplier_adjustment_notes_invoice_idx on public.supplier_invoice_adjustment_notes(invoice_id,created_at desc);
create index if not exists supplier_adjustment_notes_parties_idx on public.supplier_invoice_adjustment_notes(buyer_organization_id,supplier_organization_id,status);
alter table public.supplier_invoice_adjustment_notes enable row level security;
drop policy if exists supplier_adjustment_notes_party_read on public.supplier_invoice_adjustment_notes;
create policy supplier_adjustment_notes_party_read on public.supplier_invoice_adjustment_notes for select to authenticated using (
 private.is_lokli_org_member(buyer_organization_id,'retailer') or private.is_lokli_org_member(supplier_organization_id,'supplier')
);
revoke all on public.supplier_invoice_adjustment_notes from anon,authenticated;
grant select on public.supplier_invoice_adjustment_notes to authenticated;

alter table public.supplier_invoice_disputes drop constraint if exists supplier_invoice_disputes_status_check;
alter table public.supplier_invoice_disputes add constraint supplier_invoice_disputes_status_check
 check(status in ('open','supplier_responded','resolved_payable','resolved_credit_note','credit_note_pending'));
drop index if exists public.supplier_invoice_disputes_one_open_per_invoice;
create unique index supplier_invoice_disputes_one_open_per_invoice on public.supplier_invoice_disputes(invoice_id)
 where status in ('open','supplier_responded','credit_note_pending');

create or replace function private.create_lokli_supplier_adjustment_note(
 p_invoice_id uuid,p_note_type text,p_note_number text,p_note_date date,p_reason text,p_document_reference text,
 p_taxable_amount_paise bigint,p_cgst_paise bigint,p_sgst_paise bigint,p_igst_paise bigint,p_cess_paise bigint,p_round_off_paise bigint
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_inv public.purchase_supplier_invoices%rowtype; v_po public.purchase_orders%rowtype; v_id uuid; v_total bigint; v_applied bigint;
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
 if p_note_type='credit_note' and not private.is_lokli_org_member(v_po.supplier_organization_id,'supplier') then raise exception 'Only the linked supplier can issue a credit note' using errcode='42501'; end if;
 if p_note_type='debit_note' and not private.is_lokli_org_member(v_po.buyer_organization_id,'retailer') then raise exception 'Only the buying retailer can issue a debit note' using errcode='42501'; end if;
 if v_inv.reconciliation_status not in ('matched','accepted_with_variance','disputed') then raise exception 'Invoice must be reviewed before an adjustment note is issued'; end if;
 select coalesce(sum(total_amount_paise),0) into v_applied from public.supplier_invoice_adjustment_notes where invoice_id=v_inv.id and status='applied';
 if v_total>v_inv.invoice_total_paise-v_inv.paid_amount_paise-v_applied then raise exception 'Adjustment exceeds current unpaid invoice balance'; end if;
 insert into public.supplier_invoice_adjustment_notes(invoice_id,purchase_order_id,supplier_organization_id,buyer_organization_id,note_type,note_number,note_date,reason,document_reference,taxable_amount_paise,cgst_paise,sgst_paise,igst_paise,cess_paise,round_off_paise,issued_by)
 values(v_inv.id,v_inv.purchase_order_id,v_po.supplier_organization_id,v_po.buyer_organization_id,p_note_type,left(btrim(p_note_number),80),p_note_date,left(btrim(p_reason),2000),nullif(left(btrim(coalesce(p_document_reference,'')),120),''),coalesce(p_taxable_amount_paise,0),coalesce(p_cgst_paise,0),coalesce(p_sgst_paise,0),coalesce(p_igst_paise,0),coalesce(p_cess_paise,0),coalesce(p_round_off_paise,0),(select auth.uid()))
 returning id into v_id;
 return jsonb_build_object('note_id',v_id,'status','issued','total_amount_paise',v_total);
end $$;

create or replace function private.respond_lokli_supplier_adjustment_note(p_note_id uuid,p_accept boolean,p_response_note text default null)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v public.supplier_invoice_adjustment_notes%rowtype; v_inv public.purchase_supplier_invoices%rowtype; v_po public.purchase_orders%rowtype; v_applied bigint;
begin
 if (select auth.uid()) is null then raise exception 'Authentication required' using errcode='42501'; end if;
 select * into v from public.supplier_invoice_adjustment_notes where id=p_note_id for update;
 if not found then raise exception 'Adjustment note not found'; end if;
 select * into v_inv from public.purchase_supplier_invoices where id=v.invoice_id for update;
 select * into v_po from public.purchase_orders where id=v.purchase_order_id;
 if v.status<>'issued' then raise exception 'This adjustment note has already been responded to'; end if;
 if v.note_type='credit_note' and not private.is_lokli_org_member(v.buyer_organization_id,'retailer') then raise exception 'Only the buying retailer can acknowledge this supplier credit note' using errcode='42501'; end if;
 if v.note_type='debit_note' and not private.is_lokli_org_member(v.supplier_organization_id,'supplier') then raise exception 'Only the linked supplier can acknowledge this retailer debit note' using errcode='42501'; end if;
 if p_accept then
   select coalesce(sum(total_amount_paise),0) into v_applied from public.supplier_invoice_adjustment_notes where invoice_id=v.invoice_id and status='applied';
   if v.total_amount_paise>v_inv.invoice_total_paise-v_inv.paid_amount_paise-v_applied then raise exception 'Invoice balance changed; this note now exceeds the unpaid balance'; end if;
   update public.supplier_invoice_adjustment_notes set status='applied',responded_by=(select auth.uid()),responded_at=now(),response_note=left(coalesce(p_response_note,''),1000),applied_by=(select auth.uid()),applied_at=now(),updated_at=now() where id=v.id;
   update public.supplier_invoice_disputes set status='resolved_credit_note',resolution_note=left('Adjustment note applied: '||v.note_number,1000),resolved_by=(select auth.uid()),resolved_at=now(),updated_at=now()
     where invoice_id=v.invoice_id and status='credit_note_pending';
   return jsonb_build_object('note_id',v.id,'status','applied','adjustment_paise',v.total_amount_paise,'outstanding_paise',v_inv.invoice_total_paise-v_inv.paid_amount_paise-v_applied-v.total_amount_paise);
 else
   update public.supplier_invoice_adjustment_notes set status='rejected',responded_by=(select auth.uid()),responded_at=now(),response_note=left(coalesce(p_response_note,''),1000),updated_at=now() where id=v.id;
   return jsonb_build_object('note_id',v.id,'status','rejected');
 end if;
end $$;

create or replace function public.create_lokli_supplier_adjustment_note(
 p_invoice_id uuid,p_note_type text,p_note_number text,p_note_date date,p_reason text,p_document_reference text,
 p_taxable_amount_paise bigint,p_cgst_paise bigint,p_sgst_paise bigint,p_igst_paise bigint,p_cess_paise bigint,p_round_off_paise bigint
) returns jsonb language sql security invoker set search_path='' as $$
 select private.create_lokli_supplier_adjustment_note(p_invoice_id,p_note_type,p_note_number,p_note_date,p_reason,p_document_reference,p_taxable_amount_paise,p_cgst_paise,p_sgst_paise,p_igst_paise,p_cess_paise,p_round_off_paise);
$$;
create or replace function public.respond_lokli_supplier_adjustment_note(p_note_id uuid,p_accept boolean,p_response_note text default null)
returns jsonb language sql security invoker set search_path='' as $$
 select private.respond_lokli_supplier_adjustment_note(p_note_id,p_accept,p_response_note);
$$;
revoke all on function public.create_lokli_supplier_adjustment_note(uuid,text,text,date,text,text,bigint,bigint,bigint,bigint,bigint,bigint) from public,anon;
revoke all on function public.respond_lokli_supplier_adjustment_note(uuid,boolean,text) from public,anon;
grant execute on function public.create_lokli_supplier_adjustment_note(uuid,text,text,date,text,text,bigint,bigint,bigint,bigint,bigint,bigint) to authenticated;
grant execute on function public.respond_lokli_supplier_adjustment_note(uuid,boolean,text) to authenticated;
revoke all on function private.create_lokli_supplier_adjustment_note(uuid,text,text,date,text,text,bigint,bigint,bigint,bigint,bigint,bigint) from public,anon,authenticated;
revoke all on function private.respond_lokli_supplier_adjustment_note(uuid,boolean,text) from public,anon,authenticated;
grant execute on function private.create_lokli_supplier_adjustment_note(uuid,text,text,date,text,text,bigint,bigint,bigint,bigint,bigint,bigint) to authenticated;
grant execute on function private.respond_lokli_supplier_adjustment_note(uuid,boolean,text) to authenticated;

create or replace function private.record_lokli_supplier_invoice_payment(
 p_invoice_id uuid,p_amount_paise bigint,p_payment_method text,p_payment_date date,p_reference_number text,p_note text,p_idempotency_key uuid
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_invoice public.purchase_supplier_invoices%rowtype; v_po public.purchase_orders%rowtype;
 v_existing uuid; v_existing_invoice uuid; v_payment_id uuid; v_balance bigint; v_new_paid bigint; v_adjustments bigint;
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
 if exists(select 1 from public.supplier_invoice_disputes d where d.invoice_id=v_invoice.id and d.status in ('open','supplier_responded','credit_note_pending')) then raise exception 'Payment is locked while this supplier invoice has an open dispute or pending credit note'; end if;
 select id,invoice_id into v_existing,v_existing_invoice from public.purchase_supplier_invoice_payments where idempotency_key=p_idempotency_key;
 if v_existing is not null then if v_existing_invoice is distinct from v_invoice.id then raise exception 'Idempotency key has already been used for another invoice'; end if; return jsonb_build_object('payment_id',v_existing,'duplicate_request',true); end if;
 select coalesce(sum(total_amount_paise),0) into v_adjustments from public.supplier_invoice_adjustment_notes where invoice_id=v_invoice.id and status='applied';
 v_balance:=v_invoice.invoice_total_paise-v_invoice.paid_amount_paise-v_adjustments;
 if p_amount_paise>v_balance then raise exception 'Payment exceeds outstanding after accepted credit/debit notes'; end if;
 insert into public.purchase_supplier_invoice_payments(invoice_id,purchase_order_id,amount_paise,payment_method,payment_date,reference_number,note,idempotency_key,recorded_by)
 values(v_invoice.id,v_po.id,p_amount_paise,p_payment_method,p_payment_date,nullif(btrim(p_reference_number),''),left(coalesce(p_note,''),500),p_idempotency_key,(select auth.uid())) returning id into v_payment_id;
 v_new_paid:=v_invoice.paid_amount_paise+p_amount_paise;
 update public.purchase_supplier_invoices set paid_amount_paise=v_new_paid,
  payment_status=case when v_new_paid+v_adjustments>=invoice_total_paise then 'paid' else 'partially_paid' end where id=v_invoice.id;
 return jsonb_build_object('payment_id',v_payment_id,'paid_amount_paise',v_new_paid,
  'adjustments_paise',v_adjustments,'outstanding_paise',v_invoice.invoice_total_paise-v_new_paid-v_adjustments,
  'payment_status',case when v_new_paid+v_adjustments>=v_invoice.invoice_total_paise then 'paid' else 'partially_paid' end);
end $$;
revoke all on function private.record_lokli_supplier_invoice_payment(uuid,bigint,text,date,text,text,uuid) from public,anon,authenticated;
grant execute on function private.record_lokli_supplier_invoice_payment(uuid,bigint,text,date,text,text,uuid) to authenticated;
