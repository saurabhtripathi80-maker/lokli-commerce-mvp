-- Phase 3: private retailer onboarding documents with scoped upload and audited verification.
create table if not exists private.company_store_onboarding_documents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  store_id uuid not null,
  document_type text not null check (document_type in ('business_registration','owner_identity','address_proof','gst_certificate','other')),
  storage_path text not null unique,
  original_filename text not null check (char_length(btrim(original_filename)) between 1 and 255),
  mime_type text not null check (mime_type in ('application/pdf','image/jpeg','image/png','image/webp')),
  byte_size bigint not null check (byte_size > 0 and byte_size <= 10485760),
  review_status text not null default 'pending' check (review_status in ('pending','verified','rejected')),
  review_note text,
  uploaded_by uuid not null references auth.users(id),
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint company_store_onboarding_documents_store_org_fkey
    foreign key (store_id, organization_id)
    references public.stores(id, organization_id) on delete cascade,
  constraint company_store_onboarding_documents_path_format
    check (storage_path ~* '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\\.(pdf|jpg|jpeg|png|webp)$')
);
create index if not exists company_store_onboarding_documents_store_status_idx
  on private.company_store_onboarding_documents(store_id, document_type, review_status, created_at desc);
alter table private.company_store_onboarding_documents enable row level security;
revoke all on private.company_store_onboarding_documents from public, anon, authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('retailer-onboarding-documents','retailer-onboarding-documents',false,10485760,
  array['application/pdf','image/jpeg','image/png','image/webp']::text[])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists retailer_onboarding_documents_upload_owner on storage.objects;
create policy retailer_onboarding_documents_upload_owner on storage.objects
for insert to authenticated
with check (
  bucket_id='retailer-onboarding-documents'
  and array_length(storage.foldername(name),1)=2
  and lower(storage.extension(name)) in ('pdf','jpg','jpeg','png','webp')
  and exists (
    select 1 from public.organization_memberships m
    join public.stores s on s.organization_id=m.organization_id
    where m.organization_id=(storage.foldername(name))[1]::uuid
      and s.id=(storage.foldername(name))[2]::uuid
      and m.user_id=(select auth.uid())
      and m.role='owner' and m.status='active'
      and s.status in ('draft','active')
  )
);
drop policy if exists retailer_onboarding_documents_read_scoped on storage.objects;
create policy retailer_onboarding_documents_read_scoped on storage.objects
for select to authenticated
using (
  bucket_id='retailer-onboarding-documents'
  and array_length(storage.foldername(name),1)=2
  and exists (
    select 1 from private.company_store_onboarding_documents d
    where d.storage_path=name
      and (
        exists (select 1 from public.organization_memberships m
          where m.organization_id=d.organization_id and m.user_id=(select auth.uid())
            and m.role in ('owner','admin','manager') and m.status='active')
        or private.has_platform_dispute_permission((select auth.uid()),'platform.stores.manage')
      )
  )
);

create or replace function public.submit_lokli_store_onboarding_document(
  p_store_id uuid,p_document_type text,p_storage_path text,
  p_original_filename text,p_mime_type text,p_byte_size bigint
) returns jsonb
language plpgsql security definer set search_path=''
as $function$
declare v_actor uuid := (select auth.uid()); v_store public.stores%rowtype; v_doc private.company_store_onboarding_documents%rowtype;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if p_document_type not in ('business_registration','owner_identity','address_proof','gst_certificate','other')
    or p_original_filename is null or char_length(btrim(p_original_filename)) not between 1 and 255
    or p_mime_type not in ('application/pdf','image/jpeg','image/png','image/webp')
    or p_byte_size is null or p_byte_size not between 1 and 10485760
    or p_storage_path is null or p_storage_path !~* '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\\.(pdf|jpg|jpeg|png|webp)$'
  then raise exception 'Invalid onboarding document details' using errcode='22023'; end if;
  select * into v_store from public.stores where id=p_store_id;
  if not found or v_store.status not in ('draft','active') then raise exception 'Eligible store not found' using errcode='P0002'; end if;
  if not exists(select 1 from public.organization_memberships m where m.organization_id=v_store.organization_id
    and m.user_id=v_actor and m.role='owner' and m.status='active') then
    raise exception 'Active retailer owner membership required' using errcode='42501';
  end if;
  if split_part(p_storage_path,'/',1)<>v_store.organization_id::text
    or split_part(p_storage_path,'/',2)<>v_store.id::text
    or not exists(select 1 from storage.objects o where o.bucket_id='retailer-onboarding-documents' and o.name=p_storage_path) then
    raise exception 'Uploaded document path does not match this store or is missing from private storage' using errcode='22023';
  end if;
  insert into private.company_store_onboarding_documents(organization_id,store_id,document_type,storage_path,original_filename,mime_type,byte_size,uploaded_by)
  values(v_store.organization_id,v_store.id,p_document_type,p_storage_path,btrim(p_original_filename),p_mime_type,p_byte_size,v_actor)
  returning * into v_doc;
  insert into private.company_admin_audit_events(actor_user_id,action,reason,before_state,after_state)
  values(v_actor,'retailer.store.document_uploaded','Retailer onboarding document uploaded',
    null,jsonb_build_object('document_id',v_doc.id,'store_id',v_store.id,'document_type',v_doc.document_type));
  return jsonb_build_object('document_id',v_doc.id,'review_status',v_doc.review_status);
end;
$function$;

create or replace function public.get_lokli_company_admin_store_documents(p_store_id uuid)
returns jsonb language plpgsql stable security definer set search_path=''
as $function$
begin
  if (select auth.uid()) is null or not private.has_platform_dispute_permission((select auth.uid()),'platform.stores.manage') then
    raise exception 'Company Admin store management permission required' using errcode='42501';
  end if;
  if not exists(select 1 from public.stores where id=p_store_id) then raise exception 'Store not found' using errcode='P0002'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
    'id',d.id,'organization_id',d.organization_id,'store_id',d.store_id,'document_type',d.document_type,
    'storage_path',d.storage_path,'original_filename',d.original_filename,'mime_type',d.mime_type,
    'byte_size',d.byte_size,'review_status',d.review_status,'review_note',d.review_note,
    'uploaded_at',d.created_at,'reviewed_at',d.reviewed_at
  ) order by d.created_at desc) from private.company_store_onboarding_documents d where d.store_id=p_store_id),'[]'::jsonb);
end;
$function$;

create or replace function public.review_lokli_store_onboarding_document(p_document_id uuid,p_decision text,p_reason text)
returns jsonb language plpgsql security definer set search_path=''
as $function$
declare v_actor uuid := (select auth.uid()); v_doc private.company_store_onboarding_documents%rowtype;
begin
  if v_actor is null or not private.has_platform_dispute_permission(v_actor,'platform.stores.manage') then
    raise exception 'Company Admin store management permission required' using errcode='42501';
  end if;
  if p_decision not in ('verified','rejected') or p_reason is null or char_length(btrim(p_reason)) not between 5 and 1000 then
    raise exception 'A valid document decision and reason are required' using errcode='22023';
  end if;
  select * into v_doc from private.company_store_onboarding_documents where id=p_document_id for update;
  if not found then raise exception 'Onboarding document not found' using errcode='P0002'; end if;
  update private.company_store_onboarding_documents set review_status=p_decision,review_note=btrim(p_reason),
    reviewed_by=v_actor,reviewed_at=now(),updated_at=now() where id=p_document_id;
  insert into private.company_admin_audit_events(actor_user_id,action,reason,before_state,after_state)
  values(v_actor,'company_admin.store.document_'||p_decision,btrim(p_reason),
    jsonb_build_object('document_id',v_doc.id,'review_status',v_doc.review_status),
    jsonb_build_object('document_id',v_doc.id,'review_status',p_decision));
  return jsonb_build_object('document_id',p_document_id,'review_status',p_decision);
end;
$function$;

revoke all on function public.submit_lokli_store_onboarding_document(uuid,text,text,text,text,bigint) from public,anon;
grant execute on function public.submit_lokli_store_onboarding_document(uuid,text,text,text,text,bigint) to authenticated;
revoke all on function public.get_lokli_company_admin_store_documents(uuid) from public,anon;
grant execute on function public.get_lokli_company_admin_store_documents(uuid) to authenticated;
revoke all on function public.review_lokli_store_onboarding_document(uuid,text,text) from public,anon;
grant execute on function public.review_lokli_store_onboarding_document(uuid,text,text) to authenticated;

-- Activation is gated on the latest document of each mandatory type being verified.
create or replace function public.review_lokli_company_admin_store_onboarding(
  p_store_id uuid,p_action text,p_reason text
) returns jsonb language plpgsql security definer set search_path=''
as $function$
declare
  v_actor uuid := (select auth.uid()); v_store public.stores%rowtype; v_org public.organizations%rowtype;
  v_review private.company_store_onboarding_reviews%rowtype; v_before jsonb; v_after jsonb; v_owner_user_id uuid;
begin
  if v_actor is null or not private.has_platform_dispute_permission(v_actor,'platform.stores.manage') then
    raise exception 'Company Admin store management permission required' using errcode='42501';
  end if;
  if p_store_id is null or p_action not in ('start_review','request_changes','approve','reject') then
    raise exception 'Invalid store onboarding action' using errcode='22023';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) not between 5 and 1000 then
    raise exception 'A review reason between 5 and 1000 characters is required' using errcode='22023';
  end if;
  select * into v_store from public.stores where id=p_store_id for update;
  if not found then raise exception 'Store not found' using errcode='P0002'; end if;
  select * into v_org from public.organizations where id=v_store.organization_id for update;
  if not found or v_org.organization_type<>'retailer' then raise exception 'Retailer organisation not found' using errcode='P0002'; end if;
  insert into private.company_store_onboarding_reviews(organization_id,store_id) values(v_org.id,v_store.id) on conflict(store_id) do nothing;
  select * into v_review from private.company_store_onboarding_reviews where store_id=v_store.id for update;
  v_before:=jsonb_build_object('organization',to_jsonb(v_org),'store',to_jsonb(v_store),'review',to_jsonb(v_review));
  if p_action='start_review' then
    if v_org.status<>'pending' and v_store.status<>'draft' then raise exception 'Only pending retailer organisations or draft store branches can enter onboarding review' using errcode='22023'; end if;
    if v_review.review_status not in ('pending','changes_requested','rejected') then raise exception 'Only pending, returned or rejected applications can enter review' using errcode='22023'; end if;
    update private.company_store_onboarding_reviews set review_status='in_review',review_note=btrim(p_reason),reviewed_by=v_actor,reviewed_at=now(),updated_at=now() where store_id=v_store.id;
  elsif p_action='request_changes' then
    if v_review.review_status<>'in_review' then raise exception 'Start review before requesting changes' using errcode='22023'; end if;
    update private.company_store_onboarding_reviews set review_status='changes_requested',review_note=btrim(p_reason),reviewed_by=v_actor,reviewed_at=now(),updated_at=now() where store_id=v_store.id;
  elsif p_action='reject' then
    if v_review.review_status<>'in_review' then raise exception 'Start review before rejecting an application' using errcode='22023'; end if;
    update private.company_store_onboarding_reviews set review_status='rejected',review_note=btrim(p_reason),reviewed_by=v_actor,reviewed_at=now(),updated_at=now() where store_id=v_store.id;
  elsif p_action='approve' then
    if v_review.review_status<>'in_review' then raise exception 'Start review before approving an application' using errcode='22023'; end if;
    select om.user_id into v_owner_user_id from public.organization_memberships om
      where om.organization_id=v_org.id and om.role='owner' and om.status='active' order by om.created_at asc limit 1;
    if v_org.status='suspended' or v_store.status<>'draft' or v_owner_user_id is null then raise exception 'Active owner and draft, non-suspended store are required' using errcode='23514'; end if;
    if nullif(btrim(coalesce(v_store.address_line1,'')),'') is null or nullif(btrim(coalesce(v_store.city,'')),'') is null
      or nullif(btrim(coalesce(v_store.postal_code,'')),'') is null or v_store.latitude is null or v_store.longitude is null then
      raise exception 'Complete store address, city, PIN code and map coordinates before approval' using errcode='23514';
    end if;
    if exists(select required.document_type from (values('business_registration'),('owner_identity'),('address_proof')) required(document_type)
      where not exists(select 1 from private.company_store_onboarding_documents d where d.store_id=v_store.id
        and d.document_type=required.document_type and d.review_status='verified'
        and d.created_at=(select max(latest.created_at) from private.company_store_onboarding_documents latest
          where latest.store_id=v_store.id and latest.document_type=required.document_type))) then
      raise exception 'Required business registration, owner identity and address proof documents must be verified before approval' using errcode='23514';
    end if;
    update public.organizations set status='active',updated_at=now() where id=v_org.id and status in ('pending','active');
    update public.stores set status='active',updated_at=now() where id=v_store.id and status='draft';
    update private.company_store_onboarding_reviews set review_status='approved',review_note=btrim(p_reason),reviewed_by=v_actor,reviewed_at=now(),updated_at=now() where store_id=v_store.id;
  end if;
  select * into v_org from public.organizations where id=v_org.id;
  select * into v_store from public.stores where id=v_store.id;
  select * into v_review from private.company_store_onboarding_reviews where store_id=v_store.id;
  v_after:=jsonb_build_object('organization',to_jsonb(v_org),'store',to_jsonb(v_store),'review',to_jsonb(v_review));
  insert into private.company_admin_audit_events(actor_user_id,action,reason,before_state,after_state)
    values(v_actor,'company_admin.store.onboarding_'||p_action,btrim(p_reason),v_before,v_after);
  return jsonb_build_object('store_id',v_store.id,'organization_id',v_org.id,'review_status',v_review.review_status,
    'store_status',v_store.status,'organization_status',v_org.status);
end;
$function$;
