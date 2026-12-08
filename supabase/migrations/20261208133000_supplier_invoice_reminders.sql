create table if not exists public.supplier_invoice_reminders (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.purchase_supplier_invoices(id) on delete cascade,
  purchase_order_id uuid not null references public.purchase_orders(id) on delete cascade,
  supplier_organization_id uuid not null references public.organizations(id) on delete cascade,
  buyer_organization_id uuid not null references public.organizations(id) on delete cascade,
  sender_user_id uuid not null references auth.users(id) on delete cascade,
  recipient_user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (length(title) between 1 and 160),
  body text not null check (length(body) between 1 and 500),
  created_at timestamptz not null default now(),
  read_at timestamptz,
  constraint supplier_invoice_reminder_recipient_unique unique (id, recipient_user_id)
);
create index if not exists supplier_invoice_reminders_invoice_created_idx on public.supplier_invoice_reminders(invoice_id, created_at desc);
create index if not exists supplier_invoice_reminders_recipient_created_idx on public.supplier_invoice_reminders(recipient_user_id, created_at desc);
alter table public.supplier_invoice_reminders enable row level security;
create policy supplier_invoice_reminders_read_party on public.supplier_invoice_reminders for select to authenticated
using (
  (recipient_user_id=(select auth.uid()) and private.is_lokli_org_member(buyer_organization_id,'retailer'))
  or (sender_user_id=(select auth.uid()) and private.is_lokli_org_member(supplier_organization_id,'supplier'))
);
create policy supplier_invoice_reminders_mark_own_read on public.supplier_invoice_reminders for update to authenticated
using (recipient_user_id=(select auth.uid()) and private.is_lokli_org_member(buyer_organization_id,'retailer'))
with check (recipient_user_id=(select auth.uid()) and private.is_lokli_org_member(buyer_organization_id,'retailer'));

create or replace function public.send_lokli_supplier_invoice_reminder(p_invoice_id uuid, p_note text default null)
returns jsonb language plpgsql security definer set search_path=''
as $function$
declare
  v_invoice public.purchase_supplier_invoices%rowtype;
  v_po public.purchase_orders%rowtype;
  v_balance bigint;
  v_count integer := 0;
  v_body text;
begin
  if (select auth.uid()) is null then raise exception 'Authentication required' using errcode='42501'; end if;
  select * into v_invoice from public.purchase_supplier_invoices where id=p_invoice_id for update;
  if not found then raise exception 'Supplier invoice not found'; end if;
  select * into v_po from public.purchase_orders where id=v_invoice.purchase_order_id;
  if not private.is_lokli_org_member(v_po.supplier_organization_id,'supplier') then
    raise exception 'Only an authorized supplier member can send a payment reminder' using errcode='42501';
  end if;
  if v_invoice.reconciliation_status not in ('matched','accepted_with_variance') then raise exception 'Only reviewed supplier invoices can receive payment reminders'; end if;
  v_balance := greatest(0,v_invoice.invoice_total_paise-v_invoice.paid_amount_paise);
  if v_balance<=0 then raise exception 'This invoice is already fully paid'; end if;
  if v_invoice.due_date is null then raise exception 'Set a payment due date before sending a reminder'; end if;
  if v_invoice.due_date > current_date + 7 then raise exception 'Reminders can be sent when payment is due within 7 days'; end if;
  v_body := 'Invoice '||left(v_invoice.invoice_number,80)||' has an outstanding balance of ₹'||to_char(v_balance/100.0,'FM999G999G999G990D00')||'. Due date: '||v_invoice.due_date::text||
    case when nullif(btrim(coalesce(p_note,'')),'') is not null then '. Note: '||left(btrim(p_note),250) else '' end;
  insert into public.supplier_invoice_reminders(invoice_id,purchase_order_id,supplier_organization_id,buyer_organization_id,sender_user_id,recipient_user_id,title,body)
  select v_invoice.id,v_po.id,v_po.supplier_organization_id,v_po.buyer_organization_id,(select auth.uid()),m.user_id,'Supplier payment reminder',v_body
  from public.organization_memberships m
  where m.organization_id=v_po.buyer_organization_id and m.status='active' and m.role in ('owner','admin','manager')
    and not exists (select 1 from public.supplier_invoice_reminders r where r.invoice_id=v_invoice.id and r.recipient_user_id=m.user_id and r.created_at>now()-interval '24 hours')
  on conflict do nothing;
  get diagnostics v_count = row_count;
  if v_count=0 then raise exception 'A reminder was already sent in the last 24 hours, or no active retailer managers are available'; end if;
  return jsonb_build_object('invoice_id',v_invoice.id,'sent_to',v_count,'cooldown_hours',24);
end;
$function$;
revoke all on function public.send_lokli_supplier_invoice_reminder(uuid,text) from public, anon;
grant execute on function public.send_lokli_supplier_invoice_reminder(uuid,text) to authenticated;
grant select,update on public.supplier_invoice_reminders to authenticated;