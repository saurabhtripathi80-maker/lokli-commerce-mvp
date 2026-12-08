create table if not exists public.supplier_invoice_disputes (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.purchase_supplier_invoices(id) on delete restrict,
  purchase_order_id uuid not null references public.purchase_orders(id) on delete restrict,
  supplier_organization_id uuid not null references public.organizations(id) on delete restrict,
  buyer_organization_id uuid not null references public.organizations(id) on delete restrict,
  status text not null default 'open' check (status in ('open','supplier_responded','resolved_payable','credit_note_pending')),
  reason text not null check (length(btrim(reason)) between 5 and 2000),
  raised_by uuid not null references auth.users(id),
  supplier_response text,
  responded_by uuid references auth.users(id),
  responded_at timestamptz,
  resolution_note text,
  resolved_by uuid references auth.users(id),
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists supplier_invoice_disputes_one_open_per_invoice
  on public.supplier_invoice_disputes(invoice_id) where status in ('open','supplier_responded','credit_note_pending');
create index if not exists supplier_invoice_disputes_supplier_status_idx
  on public.supplier_invoice_disputes(supplier_organization_id,status,created_at desc);
create index if not exists supplier_invoice_disputes_buyer_status_idx
  on public.supplier_invoice_disputes(buyer_organization_id,status,created_at desc);
alter table public.supplier_invoice_disputes enable row level security;
drop policy if exists supplier_invoice_disputes_member_read on public.supplier_invoice_disputes;
create policy supplier_invoice_disputes_member_read on public.supplier_invoice_disputes
for select to authenticated using (
  private.is_lokli_org_member(buyer_organization_id,'retailer')
  or private.is_lokli_org_member(supplier_organization_id,'supplier')
);
revoke all on public.supplier_invoice_disputes from anon, authenticated;
grant select on public.supplier_invoice_disputes to authenticated;

create or replace function private.open_lokli_supplier_invoice_dispute(p_invoice_id uuid,p_reason text)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_invoice public.purchase_supplier_invoices%rowtype; v_po public.purchase_orders%rowtype; v_id uuid;
begin
 if (select auth.uid()) is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if length(btrim(coalesce(p_reason,'')))<5 then raise exception 'Add a clear dispute reason (at least 5 characters)'; end if;
 select * into v_invoice from public.purchase_supplier_invoices where id=p_invoice_id for update;
 if not found then raise exception 'Supplier invoice not found'; end if;
 select * into v_po from public.purchase_orders where id=v_invoice.purchase_order_id for update;
 if not private.is_lokli_org_member(v_po.buyer_organization_id,'retailer') then raise exception 'Only the buying retailer can raise this dispute' using errcode='42501'; end if;
 if v_invoice.payment_status='paid' then raise exception 'A fully settled invoice cannot be disputed in this workflow'; end if;
 if exists(select 1 from public.supplier_invoice_disputes d where d.invoice_id=v_invoice.id and d.status in ('open','supplier_responded','credit_note_pending')) then raise exception 'An active dispute already exists for this invoice'; end if;
 insert into public.supplier_invoice_disputes(invoice_id,purchase_order_id,supplier_organization_id,buyer_organization_id,reason,raised_by)
 values(v_invoice.id,v_po.id,v_po.supplier_organization_id,v_po.buyer_organization_id,left(btrim(p_reason),2000),(select auth.uid()))
 returning id into v_id;
 update public.purchase_supplier_invoices set reconciliation_status='disputed',review_note=left('Dispute opened: '||btrim(p_reason),1000),reviewed_by=(select auth.uid()),reviewed_at=now() where id=v_invoice.id;
 return jsonb_build_object('dispute_id',v_id,'status','open');
end $$;

create or replace function private.respond_lokli_supplier_invoice_dispute(p_dispute_id uuid,p_response text)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v public.supplier_invoice_disputes%rowtype;
begin
 if (select auth.uid()) is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if length(btrim(coalesce(p_response,'')))<5 then raise exception 'Add a meaningful supplier response (at least 5 characters)'; end if;
 select * into v from public.supplier_invoice_disputes where id=p_dispute_id for update;
 if not found then raise exception 'Dispute not found'; end if;
 if not private.is_lokli_org_member(v.supplier_organization_id,'supplier') then raise exception 'Only the linked supplier can respond' using errcode='42501'; end if;
 if v.status<>'open' then raise exception 'This dispute is not awaiting a supplier response'; end if;
 update public.supplier_invoice_disputes set status='supplier_responded',supplier_response=left(btrim(p_response),2000),responded_by=(select auth.uid()),responded_at=now(),updated_at=now() where id=v.id;
 return jsonb_build_object('dispute_id',v.id,'status','supplier_responded');
end $$;

create or replace function private.resolve_lokli_supplier_invoice_dispute(p_dispute_id uuid,p_outcome text,p_note text)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v public.supplier_invoice_disputes%rowtype;
begin
 if (select auth.uid()) is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if p_outcome not in ('payable','credit_note_pending') then raise exception 'Choose payable or credit note pending'; end if;
 if length(btrim(coalesce(p_note,'')))<5 then raise exception 'Add a resolution note (at least 5 characters)'; end if;
 select * into v from public.supplier_invoice_disputes where id=p_dispute_id for update;
 if not found then raise exception 'Dispute not found'; end if;
 if not private.is_lokli_org_member(v.buyer_organization_id,'retailer') then raise exception 'Only the buying retailer can record the resolution' using errcode='42501'; end if;
 if v.status not in ('open','supplier_responded') then raise exception 'This dispute is not ready for resolution'; end if;
 update public.supplier_invoice_disputes set status=case when p_outcome='payable' then 'resolved_payable' else 'credit_note_pending' end,resolution_note=left(btrim(p_note),2000),resolved_by=(select auth.uid()),resolved_at=now(),updated_at=now() where id=v.id;
 if p_outcome='payable' then
   update public.purchase_supplier_invoices set reconciliation_status='accepted_with_variance',review_note=left('Dispute resolved payable: '||btrim(p_note),1000),reviewed_by=(select auth.uid()),reviewed_at=now()
   where id=v.invoice_id and reconciliation_status='disputed';
 end if;
 return jsonb_build_object('dispute_id',v.id,'status',case when p_outcome='payable' then 'resolved_payable' else 'credit_note_pending' end);
end $$;

create or replace function public.open_lokli_supplier_invoice_dispute(p_invoice_id uuid,p_reason text)
returns jsonb language sql security invoker set search_path='' as $$ select private.open_lokli_supplier_invoice_dispute(p_invoice_id,p_reason); $$;
create or replace function public.respond_lokli_supplier_invoice_dispute(p_dispute_id uuid,p_response text)
returns jsonb language sql security invoker set search_path='' as $$ select private.respond_lokli_supplier_invoice_dispute(p_dispute_id,p_response); $$;
create or replace function public.resolve_lokli_supplier_invoice_dispute(p_dispute_id uuid,p_outcome text,p_note text)
returns jsonb language sql security invoker set search_path='' as $$ select private.resolve_lokli_supplier_invoice_dispute(p_dispute_id,p_outcome,p_note); $$;
revoke all on function public.open_lokli_supplier_invoice_dispute(uuid,text) from public,anon;
revoke all on function public.respond_lokli_supplier_invoice_dispute(uuid,text) from public,anon;
revoke all on function public.resolve_lokli_supplier_invoice_dispute(uuid,text,text) from public,anon;
grant execute on function public.open_lokli_supplier_invoice_dispute(uuid,text) to authenticated;
grant execute on function public.respond_lokli_supplier_invoice_dispute(uuid,text) to authenticated;
grant execute on function public.resolve_lokli_supplier_invoice_dispute(uuid,text,text) to authenticated;
revoke all on function private.open_lokli_supplier_invoice_dispute(uuid,text) from public,anon;
revoke all on function private.respond_lokli_supplier_invoice_dispute(uuid,text) from public,anon;
revoke all on function private.resolve_lokli_supplier_invoice_dispute(uuid,text,text) from public,anon;
grant execute on function private.open_lokli_supplier_invoice_dispute(uuid,text) to authenticated;
grant execute on function private.respond_lokli_supplier_invoice_dispute(uuid,text) to authenticated;
grant execute on function private.resolve_lokli_supplier_invoice_dispute(uuid,text,text) to authenticated;
grant execute on function private.record_lokli_supplier_invoice_payment(uuid,bigint,text,date,text,text,uuid) to authenticated;

create or replace function private.record_lokli_supplier_invoice_payment(
 p_invoice_id uuid,p_amount_paise bigint,p_payment_method text,p_payment_date date,
 p_reference_number text,p_note text,p_idempotency_key uuid
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_invoice public.purchase_supplier_invoices%rowtype; v_po public.purchase_orders%rowtype;
 v_existing uuid; v_existing_invoice uuid; v_payment_id uuid; v_balance bigint; v_new_paid bigint;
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
 if v_existing is not null then
  if v_existing_invoice is distinct from v_invoice.id then raise exception 'Idempotency key has already been used for another invoice'; end if;
  return jsonb_build_object('payment_id',v_existing,'duplicate_request',true);
 end if;
 v_balance:=v_invoice.invoice_total_paise-v_invoice.paid_amount_paise;
 if p_amount_paise>v_balance then raise exception 'Payment exceeds the outstanding invoice balance'; end if;
 insert into public.purchase_supplier_invoice_payments(invoice_id,purchase_order_id,amount_paise,payment_method,payment_date,reference_number,note,idempotency_key,recorded_by)
 values(v_invoice.id,v_po.id,p_amount_paise,p_payment_method,p_payment_date,nullif(btrim(p_reference_number),''),left(coalesce(p_note,''),500),p_idempotency_key,(select auth.uid()))
 returning id into v_payment_id;
 v_new_paid:=v_invoice.paid_amount_paise+p_amount_paise;
 update public.purchase_supplier_invoices set paid_amount_paise=v_new_paid,payment_status=case when v_new_paid=invoice_total_paise then 'paid' else 'partially_paid' end where id=v_invoice.id;
 return jsonb_build_object('payment_id',v_payment_id,'paid_amount_paise',v_new_paid,'outstanding_paise',v_invoice.invoice_total_paise-v_new_paid,'payment_status',case when v_new_paid=invoice_total_paise then 'paid' else 'partially_paid' end);
end $$;
revoke all on function private.record_lokli_supplier_invoice_payment(uuid,bigint,text,date,text,text,uuid) from public,anon;
grant execute on function private.record_lokli_supplier_invoice_payment(uuid,bigint,text,date,text,text,uuid) to authenticated;
