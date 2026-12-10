begin;

create table if not exists public.purchase_supplier_statement_reconciliations (
 id uuid primary key default gen_random_uuid(),
 uploader_organization_id uuid not null references public.organizations(id) on delete restrict,
 counterparty_organization_id uuid not null references public.organizations(id) on delete restrict,
 statement_period_start date not null,
 statement_period_end date not null,
 statement_file_name text,
 uploaded_by uuid not null references auth.users(id),
 row_count integer not null default 0 check (row_count between 0 and 500),
 matched_count integer not null default 0 check (matched_count between 0 and row_count),
 variance_count integer not null default 0 check (variance_count between 0 and row_count),
 missing_count integer not null default 0 check (missing_count between 0 and row_count),
 created_at timestamptz not null default now(),
 check (statement_period_end>=statement_period_start),
 check (uploader_organization_id<>counterparty_organization_id)
);
create index if not exists purchase_supplier_statement_reconciliations_pair_idx
 on public.purchase_supplier_statement_reconciliations(uploader_organization_id,counterparty_organization_id,created_at desc);

create table if not exists public.purchase_supplier_statement_reconciliation_lines (
 id uuid primary key default gen_random_uuid(),
 reconciliation_id uuid not null references public.purchase_supplier_statement_reconciliations(id) on delete restrict,
 line_number integer not null check (line_number>0),
 statement_invoice_number text not null,
 statement_invoice_date date,
 statement_invoice_total_paise bigint not null check (statement_invoice_total_paise>=0),
 statement_paid_amount_paise bigint not null check (statement_paid_amount_paise>=0),
 statement_due_date date,
 lokli_invoice_id uuid references public.purchase_supplier_invoices(id) on delete restrict,
 lokli_invoice_date date,
 lokli_invoice_total_paise bigint,
 lokli_paid_amount_paise bigint,
 lokli_due_date date,
 invoice_date_matches boolean,
 invoice_total_variance_paise bigint,
 paid_amount_variance_paise bigint,
 due_date_matches boolean,
 mismatch_fields text[] not null default '{}',
 match_status text not null check (match_status in ('matched','variance','invoice_missing','multiple_matches')),
 created_at timestamptz not null default now(),
 unique(reconciliation_id,line_number),
 check (statement_paid_amount_paise<=statement_invoice_total_paise)
);
create index if not exists purchase_supplier_statement_reconciliation_lines_run_idx
 on public.purchase_supplier_statement_reconciliation_lines(reconciliation_id,line_number);
create index if not exists purchase_supplier_statement_reconciliation_lines_invoice_idx
 on public.purchase_supplier_statement_reconciliation_lines(lokli_invoice_id);

alter table public.purchase_supplier_statement_reconciliations enable row level security;
alter table public.purchase_supplier_statement_reconciliation_lines enable row level security;
drop policy if exists purchase_supplier_statement_reconciliations_read_party on public.purchase_supplier_statement_reconciliations;
create policy purchase_supplier_statement_reconciliations_read_party
 on public.purchase_supplier_statement_reconciliations for select to authenticated
 using (
  (
   private.is_lokli_org_member(uploader_organization_id,'retailer')
   or private.is_lokli_org_member(uploader_organization_id,'supplier')
   or private.is_lokli_org_member(counterparty_organization_id,'retailer')
   or private.is_lokli_org_member(counterparty_organization_id,'supplier')
  )
  and exists(
   select 1 from public.purchase_orders po
   where (po.buyer_organization_id=uploader_organization_id and po.supplier_organization_id=counterparty_organization_id)
      or (po.supplier_organization_id=uploader_organization_id and po.buyer_organization_id=counterparty_organization_id)
  )
 );
drop policy if exists purchase_supplier_statement_reconciliation_lines_read_party on public.purchase_supplier_statement_reconciliation_lines;
create policy purchase_supplier_statement_reconciliation_lines_read_party
 on public.purchase_supplier_statement_reconciliation_lines for select to authenticated
 using (exists(
  select 1 from public.purchase_supplier_statement_reconciliations r
  where r.id=reconciliation_id
   and (
    private.is_lokli_org_member(r.uploader_organization_id,'retailer')
    or private.is_lokli_org_member(r.uploader_organization_id,'supplier')
    or private.is_lokli_org_member(r.counterparty_organization_id,'retailer')
    or private.is_lokli_org_member(r.counterparty_organization_id,'supplier')
   )
   and exists(
    select 1 from public.purchase_orders po
    where (po.buyer_organization_id=r.uploader_organization_id and po.supplier_organization_id=r.counterparty_organization_id)
       or (po.supplier_organization_id=r.uploader_organization_id and po.buyer_organization_id=r.counterparty_organization_id)
   )
 ));
revoke all on public.purchase_supplier_statement_reconciliations from public,anon,authenticated;
revoke all on public.purchase_supplier_statement_reconciliation_lines from public,anon,authenticated;
grant select on public.purchase_supplier_statement_reconciliations to authenticated;
grant select on public.purchase_supplier_statement_reconciliation_lines to authenticated;

create or replace function private.create_lokli_supplier_statement_reconciliation(
 p_uploader_organization_id uuid,
 p_counterparty_organization_id uuid,
 p_period_start date,
 p_period_end date,
 p_statement_file_name text,
 p_rows jsonb
)
returns jsonb language plpgsql volatile security definer set search_path=''
as $$
declare
 v_user uuid:=(select auth.uid());
 v_uploader uuid;
 v_run_id uuid;
 v_row jsonb;
 v_line_number integer:=0;
 v_match_count integer;
 v_invoice public.purchase_supplier_invoices%rowtype;
 v_total bigint;
 v_paid bigint;
 v_due date;
 v_invoice_number text;
 v_mismatches text[];
 v_status text;
 v_matched integer:=0;
 v_variance integer:=0;
 v_missing integer:=0;
 v_total_rows integer;
begin
 if v_user is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if p_uploader_organization_id is null or p_counterparty_organization_id is null
   or p_counterparty_organization_id=p_uploader_organization_id then
  raise exception 'Select the statement-owning organisation and its counterparty';
 end if;
 if p_period_start is null or p_period_end is null or p_period_end<p_period_start then
  raise exception 'Provide a valid statement period';
 end if;
 if p_rows is null or jsonb_typeof(p_rows) is distinct from 'array' then raise exception 'Statement rows must be a JSON array'; end if;
 v_total_rows:=jsonb_array_length(p_rows);
 if v_total_rows<1 or v_total_rows>500 then raise exception 'Upload between 1 and 500 statement rows'; end if;
 v_uploader:=p_uploader_organization_id;
 if not (
  (private.is_lokli_org_member(v_uploader,'retailer') or private.is_lokli_org_member(v_uploader,'supplier'))
  and private.has_org_role(v_uploader,array['owner','admin']::text[])
 ) then raise exception 'Active owner/admin membership in the statement-owning organisation is required' using errcode='42501'; end if;
 if not (
  (private.is_lokli_org_member(v_uploader,'retailer') and private.is_lokli_org_member(p_counterparty_organization_id,'supplier'))
  or
  (private.is_lokli_org_member(v_uploader,'supplier') and private.is_lokli_org_member(p_counterparty_organization_id,'retailer'))
 ) then raise exception 'Statement counterparty must be the opposite trading organisation'; end if;
 if not exists(
  select 1 from public.purchase_orders po
  where (po.buyer_organization_id=v_uploader and po.supplier_organization_id=p_counterparty_organization_id)
     or (po.supplier_organization_id=v_uploader and po.buyer_organization_id=p_counterparty_organization_id)
 ) then raise exception 'No purchase-order relationship exists for this trading pair'; end if;

 insert into public.purchase_supplier_statement_reconciliations(
  uploader_organization_id,counterparty_organization_id,statement_period_start,statement_period_end,
  statement_file_name,uploaded_by,row_count
 ) values (
  v_uploader,p_counterparty_organization_id,p_period_start,p_period_end,
  left(nullif(btrim(p_statement_file_name),''),180),v_user,v_total_rows
 ) returning id into v_run_id;

 for v_row in select value from jsonb_array_elements(p_rows)
 loop
  v_line_number:=v_line_number+1;
  v_invoice_number:=left(btrim(coalesce(v_row->>'invoice_number','')),120);
  if v_invoice_number='' then raise exception 'Statement row % is missing invoice_number',v_line_number; end if;
  if coalesce(v_row->>'invoice_total_paise','') !~ '^[0-9]+$'
    or coalesce(v_row->>'paid_amount_paise','') !~ '^[0-9]+$' then
   raise exception 'Statement row % must contain integer invoice_total_paise and paid_amount_paise',v_line_number;
  end if;
  v_total:=(v_row->>'invoice_total_paise')::bigint;
  v_paid:=(v_row->>'paid_amount_paise')::bigint;
  if v_total<0 or v_paid<0 or v_paid>v_total then raise exception 'Statement row % has invalid invoice or paid amount',v_line_number; end if;
  v_due:=nullif(v_row->>'due_date','')::date;
  v_mismatches:='{}';
  v_match_count:=0;
  v_invoice:=null;
  if v_uploader is not null then
   select count(*) into v_match_count
   from public.purchase_supplier_invoices i
   join public.purchase_orders po on po.id=i.purchase_order_id
   where i.invoice_number=v_invoice_number
    and ((po.buyer_organization_id=v_uploader and po.supplier_organization_id=p_counterparty_organization_id)
      or (po.supplier_organization_id=v_uploader and po.buyer_organization_id=p_counterparty_organization_id));
  end if;
  if v_match_count=0 then
   v_status:='invoice_missing'; v_missing:=v_missing+1; v_mismatches:=array_append(v_mismatches,'invoice_missing');
  elsif v_match_count>1 then
   v_status:='multiple_matches'; v_variance:=v_variance+1;
   v_mismatches:=array_append(v_mismatches,'multiple_matches');
  else
   select i.* into v_invoice
   from public.purchase_supplier_invoices i
   join public.purchase_orders po on po.id=i.purchase_order_id
   where i.invoice_number=v_invoice_number
    and ((po.buyer_organization_id=v_uploader and po.supplier_organization_id=p_counterparty_organization_id)
      or (po.supplier_organization_id=v_uploader and po.buyer_organization_id=p_counterparty_organization_id))
   limit 1;
   if nullif(v_row->>'invoice_date','')::date is distinct from v_invoice.invoice_date then v_mismatches:=array_append(v_mismatches,'invoice_date'); end if;
   if v_total<>v_invoice.invoice_total_paise then v_mismatches:=array_append(v_mismatches,'invoice_total'); end if;
   if v_paid<>v_invoice.paid_amount_paise then v_mismatches:=array_append(v_mismatches,'paid_amount'); end if;
   if v_due is distinct from v_invoice.due_date then v_mismatches:=array_append(v_mismatches,'due_date'); end if;
   if cardinality(v_mismatches)=0 then v_status:='matched';v_matched:=v_matched+1;
   else v_status:='variance';v_variance:=v_variance+1; end if;
  end if;
  insert into public.purchase_supplier_statement_reconciliation_lines(
   reconciliation_id,line_number,statement_invoice_number,statement_invoice_date,
   statement_invoice_total_paise,statement_paid_amount_paise,statement_due_date,
   lokli_invoice_id,lokli_invoice_date,lokli_invoice_total_paise,lokli_paid_amount_paise,lokli_due_date,
   invoice_date_matches,invoice_total_variance_paise,paid_amount_variance_paise,due_date_matches,mismatch_fields,match_status
  ) values (
   v_run_id,v_line_number,v_invoice_number,nullif(v_row->>'invoice_date','')::date,
   v_total,v_paid,v_due,
   case when v_match_count=1 then v_invoice.id else null end,
   case when v_match_count=1 then v_invoice.invoice_date else null end,
   case when v_match_count=1 then v_invoice.invoice_total_paise else null end,
   case when v_match_count=1 then v_invoice.paid_amount_paise else null end,
   case when v_match_count=1 then v_invoice.due_date else null end,
   case when v_match_count=1 then nullif(v_row->>'invoice_date','')::date is not distinct from v_invoice.invoice_date else null end,
   case when v_match_count=1 then v_total-v_invoice.invoice_total_paise else null end,
   case when v_match_count=1 then v_paid-v_invoice.paid_amount_paise else null end,
   case when v_match_count=1 then v_due is not distinct from v_invoice.due_date else null end,
   v_mismatches,v_status
  );
 end loop;
 update public.purchase_supplier_statement_reconciliations
 set matched_count=v_matched,variance_count=v_variance,missing_count=v_missing
 where id=v_run_id;
 return jsonb_build_object('reconciliation_id',v_run_id,'row_count',v_total_rows,
  'matched_count',v_matched,'variance_count',v_variance,'missing_count',v_missing);
end;
$$;

create or replace function public.create_lokli_supplier_statement_reconciliation(
 p_uploader_organization_id uuid,p_counterparty_organization_id uuid,p_period_start date,p_period_end date,p_statement_file_name text,p_rows jsonb
)
returns jsonb language sql volatile security invoker set search_path=''
as $$ select private.create_lokli_supplier_statement_reconciliation(
 p_uploader_organization_id,p_counterparty_organization_id,p_period_start,p_period_end,p_statement_file_name,p_rows
); $$;
revoke all on function private.create_lokli_supplier_statement_reconciliation(uuid,uuid,date,date,text,jsonb) from public,anon,authenticated;
grant execute on function private.create_lokli_supplier_statement_reconciliation(uuid,uuid,date,date,text,jsonb) to authenticated;
revoke all on function public.create_lokli_supplier_statement_reconciliation(uuid,uuid,date,date,text,jsonb) from public,anon;
grant execute on function public.create_lokli_supplier_statement_reconciliation(uuid,uuid,date,date,text,jsonb) to authenticated;

commit;
