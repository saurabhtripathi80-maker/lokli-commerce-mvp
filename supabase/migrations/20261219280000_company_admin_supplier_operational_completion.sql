-- Supplier management completion: optional documents, operational drill-down and risk visibility.
create table if not exists public.supplier_onboarding_details (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  contact_name text,
  contact_email text,
  contact_phone text,
  address text,
  city text,
  state text,
  postal_code text,
  business_type text,
  notes text,
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now()
);
alter table public.supplier_onboarding_details enable row level security;
drop policy if exists supplier_onboarding_details_member_read on public.supplier_onboarding_details;
create policy supplier_onboarding_details_member_read on public.supplier_onboarding_details for select to authenticated
using (
  exists(select 1 from public.organization_memberships m where m.organization_id=supplier_onboarding_details.organization_id and m.user_id=(select auth.uid()) and m.status='active')
  or private.has_platform_dispute_permission((select auth.uid()),'platform.read')
);
drop policy if exists supplier_onboarding_details_member_write on public.supplier_onboarding_details;
create policy supplier_onboarding_details_member_write on public.supplier_onboarding_details for all to authenticated
using (exists(select 1 from public.organization_memberships m where m.organization_id=supplier_onboarding_details.organization_id and m.user_id=(select auth.uid()) and m.status='active'))
with check (exists(select 1 from public.organization_memberships m where m.organization_id=supplier_onboarding_details.organization_id and m.user_id=(select auth.uid()) and m.status='active'));
grant select,insert,update on public.supplier_onboarding_details to authenticated;

create table if not exists public.supplier_onboarding_documents (
  id uuid primary key default gen_random_uuid(),
  supplier_organization_id uuid not null references public.organizations(id) on delete cascade,
  document_type text not null default 'other',
  file_name text not null,
  storage_path text not null unique,
  mime_type text,
  review_status text not null default 'pending' check (review_status in ('pending','verified','rejected')),
  review_note text,
  uploaded_by uuid not null references auth.users(id),
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists supplier_onboarding_documents_supplier_idx on public.supplier_onboarding_documents(supplier_organization_id,created_at desc);
alter table public.supplier_onboarding_documents enable row level security;
drop policy if exists supplier_documents_member_read on public.supplier_onboarding_documents;
create policy supplier_documents_member_read on public.supplier_onboarding_documents for select to authenticated
using (
  exists(select 1 from public.organization_memberships m where m.organization_id=supplier_organization_id and m.user_id=(select auth.uid()) and m.status='active')
  or private.has_platform_dispute_permission((select auth.uid()),'platform.read')
);
drop policy if exists supplier_documents_member_insert on public.supplier_onboarding_documents;
create policy supplier_documents_member_insert on public.supplier_onboarding_documents for insert to authenticated
with check (
  uploaded_by=(select auth.uid()) and
  exists(select 1 from public.organization_memberships m where m.organization_id=supplier_organization_id and m.user_id=(select auth.uid()) and m.status='active') and
  exists(select 1 from public.organizations o where o.id=supplier_organization_id and o.organization_type='supplier')
);
grant select,insert on public.supplier_onboarding_documents to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('supplier-onboarding-documents','supplier-onboarding-documents',false,10485760,array['application/pdf','image/jpeg','image/png','image/webp'])
on conflict(id) do update set public=false,file_size_limit=10485760,allowed_mime_types=array['application/pdf','image/jpeg','image/png','image/webp'];

drop policy if exists supplier_onboarding_storage_insert on storage.objects;
create policy supplier_onboarding_storage_insert on storage.objects for insert to authenticated
with check (
 bucket_id='supplier-onboarding-documents' and
 exists(select 1 from public.organization_memberships m where m.organization_id::text=(storage.foldername(name))[1] and m.user_id=(select auth.uid()) and m.status='active')
);
drop policy if exists supplier_onboarding_storage_read on storage.objects;
create policy supplier_onboarding_storage_read on storage.objects for select to authenticated
using (
 bucket_id='supplier-onboarding-documents' and (
  exists(select 1 from public.organization_memberships m where m.organization_id::text=(storage.foldername(name))[1] and m.user_id=(select auth.uid()) and m.status='active')
  or private.has_platform_dispute_permission((select auth.uid()),'platform.read')
 )
);

create or replace function public.admin_review_lokli_supplier_document(p_document_id uuid,p_review_status text,p_review_note text default null)
returns jsonb language plpgsql security definer set search_path=''
as $function$
declare v_actor uuid:=auth.uid(); v_doc public.supplier_onboarding_documents%rowtype;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 if not private.has_platform_dispute_permission(v_actor,'platform.supplier.manage') then raise exception 'Supplier management permission required' using errcode='42501'; end if;
 if p_review_status not in ('pending','verified','rejected') then raise exception 'Invalid document review status' using errcode='22023'; end if;
 update public.supplier_onboarding_documents set review_status=p_review_status,review_note=nullif(btrim(coalesce(p_review_note,'')),''),reviewed_by=v_actor,reviewed_at=now()
 where id=p_document_id returning * into v_doc;
 if not found then raise exception 'Supplier document not found' using errcode='P0002'; end if;
 insert into private.company_admin_audit_events(actor_user_id,action,reason,before_state,after_state)
 values(v_actor,'company_admin.supplier.document_reviewed',coalesce(p_review_note,'Document review status updated'),
  jsonb_build_object('document_id',v_doc.id,'review_status','previous'),
  jsonb_build_object('document_id',v_doc.id,'supplier_organization_id',v_doc.supplier_organization_id,'review_status',v_doc.review_status));
 return jsonb_build_object('id',v_doc.id,'review_status',v_doc.review_status,'reviewed_at',v_doc.reviewed_at);
end;
$function$;
revoke all on function public.admin_review_lokli_supplier_document(uuid,text,text) from public,anon;
grant execute on function public.admin_review_lokli_supplier_document(uuid,text,text) to authenticated;

create or replace function public.get_lokli_company_admin_supplier_operational_detail(p_supplier_organization_id uuid)
returns jsonb language plpgsql stable security definer set search_path=''
as $function$
declare v_actor uuid:=auth.uid(); v_result jsonb;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 if not private.has_platform_dispute_permission(v_actor,'platform.read') then raise exception 'Company Admin platform read permission required' using errcode='42501'; end if;
 if not exists(select 1 from public.organizations o where o.id=p_supplier_organization_id and o.organization_type='supplier'
  and not exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=o.id)) then
  raise exception 'Supplier organisation not found' using errcode='P0002';
 end if;
 with po as (
  select p.* from public.purchase_orders p where p.supplier_organization_id=p_supplier_organization_id
 ), invoice_due as (
  select i.*,p.buyer_organization_id,p.po_number from public.purchase_supplier_invoices i join po p on p.id=i.purchase_order_id
 ), credit as (
  select t.retailer_organization_id,t.credit_limit_paise,t.status,
   coalesce((select sum(greatest(i.invoice_total_paise-i.paid_amount_paise,0)) from invoice_due i where i.buyer_organization_id=t.retailer_organization_id),0)::bigint exposure
  from public.supplier_retailer_trade_terms t where t.supplier_organization_id=p_supplier_organization_id and t.status='active'
 ), grn as (
  select g.id,g.grn_number,g.purchase_order_id,g.dispatch_id,g.received_at,g.note,p.po_number,p.buyer_name_snapshot
  from public.purchase_goods_receipts g join po p on p.id=g.purchase_order_id
 ), dispatch as (
  select d.id,d.dispatch_number,d.supplier_invoice_number,d.supplier_invoice_date,d.eway_bill_number,d.transporter_name,d.lr_number,d.note,d.dispatched_at,p.id purchase_order_id,p.po_number,p.buyer_name_snapshot,p.expected_delivery_date,p.status po_status
  from public.purchase_order_dispatches d join po p on p.id=d.purchase_order_id
 ), performance as (
  select count(*) filter(where p.expected_delivery_date is not null and p.received_at is not null)::int measured,
   count(*) filter(where p.expected_delivery_date is not null and p.received_at is not null and p.received_at::date<=p.expected_delivery_date)::int on_time,
   count(*) filter(where p.expected_delivery_date<current_date and p.status not in ('received','cancelled','rejected'))::int delayed_open
  from po p
 )
 select jsonb_build_object(
  'purchase_orders',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'po_number',p.po_number,'buyer_name',p.buyer_name_snapshot,'status',p.status,'total_paise',p.grand_total_paise,'created_at',p.created_at,'expected_delivery_date',p.expected_delivery_date,'dispatched_at',p.dispatched_at,'received_at',p.received_at) order by p.created_at desc) from (select * from po order by created_at desc limit 100)p),'[]'::jsonb),
  'dispatches',coalesce((select jsonb_agg(to_jsonb(d) order by d.dispatched_at desc) from (select * from dispatch order by dispatched_at desc limit 100)d),'[]'::jsonb),
  'grns',coalesce((select jsonb_agg(to_jsonb(g) order by g.received_at desc) from (select * from grn order by received_at desc limit 100)g),'[]'::jsonb),
  'invoices',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'invoice_number',i.invoice_number,'invoice_date',i.invoice_date,'due_date',i.due_date,'po_number',i.po_number,'invoice_total_paise',i.invoice_total_paise,'paid_amount_paise',i.paid_amount_paise,'outstanding_paise',greatest(i.invoice_total_paise-i.paid_amount_paise,0),'payment_status',i.payment_status,'reconciliation_status',i.reconciliation_status) order by i.invoice_date desc) from invoice_due i),'[]'::jsonb),
  'credit_exposure',coalesce((select jsonb_agg(jsonb_build_object('retailer_organization_id',c.retailer_organization_id,'retailer_name',o.name,'credit_limit_paise',c.credit_limit_paise,'exposure_paise',c.exposure,'utilization_percent',case when c.credit_limit_paise>0 then round(c.exposure::numeric*100/c.credit_limit_paise,1) else null end,'risk',case when c.credit_limit_paise>0 and c.exposure>c.credit_limit_paise then 'over_limit' when c.credit_limit_paise>0 and c.exposure>=c.credit_limit_paise*0.8 then 'near_limit' else 'normal' end) order by c.exposure desc) from credit c join public.organizations o on o.id=c.retailer_organization_id),'[]'::jsonb),
  'performance',(select jsonb_build_object('measured_orders',measured,'on_time_orders',on_time,'otif_percent',case when measured>0 then round(on_time::numeric*100/measured,1) else null end,'delayed_open_orders',delayed_open) from performance),
  'documents',coalesce((select jsonb_agg(jsonb_build_object('id',d.id,'document_type',d.document_type,'file_name',d.file_name,'storage_path',d.storage_path,'mime_type',d.mime_type,'review_status',d.review_status,'review_note',d.review_note,'created_at',d.created_at) order by d.created_at desc) from public.supplier_onboarding_documents d where d.supplier_organization_id=p_supplier_organization_id),'[]'::jsonb),
  'onboarding',coalesce((select to_jsonb(d) - 'updated_by' from public.supplier_onboarding_details d where d.organization_id=p_supplier_organization_id),'{}'::jsonb),
  'alerts',jsonb_build_object('delayed_dispatches',(select count(*)::int from po p where p.expected_delivery_date<current_date and p.status not in ('received','cancelled','rejected')),'credit_limit_risks',(select count(*)::int from credit c where c.credit_limit_paise>0 and c.exposure>=c.credit_limit_paise*0.8))
 ) into v_result;
 return v_result;
end;
$function$;
revoke all on function public.get_lokli_company_admin_supplier_operational_detail(uuid) from public,anon;
grant execute on function public.get_lokli_company_admin_supplier_operational_detail(uuid) to authenticated;
