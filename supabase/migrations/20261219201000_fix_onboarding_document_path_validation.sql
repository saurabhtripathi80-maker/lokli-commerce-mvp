alter table private.company_store_onboarding_documents
  drop constraint if exists company_store_onboarding_documents_path_format;
alter table private.company_store_onboarding_documents
  add constraint company_store_onboarding_documents_path_format
  check (storage_path ~* '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}[.](pdf|jpg|jpeg|png|webp)$');

create or replace function public.submit_lokli_store_onboarding_document(
  p_store_id uuid,p_document_type text,p_storage_path text,
  p_original_filename text,p_mime_type text,p_byte_size bigint
) returns jsonb language plpgsql security definer set search_path=''
as $function$
declare v_actor uuid := (select auth.uid()); v_store public.stores%rowtype; v_doc private.company_store_onboarding_documents%rowtype;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if p_document_type is null or p_document_type not in ('business_registration','owner_identity','address_proof','gst_certificate','other')
    or p_original_filename is null or char_length(btrim(p_original_filename)) not between 1 and 255
    or p_mime_type is null or p_mime_type not in ('application/pdf','image/jpeg','image/png','image/webp')
    or p_byte_size is null or p_byte_size not between 1 and 10485760
    or p_storage_path is null or p_storage_path !~* '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}[.](pdf|jpg|jpeg|png|webp)$'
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
