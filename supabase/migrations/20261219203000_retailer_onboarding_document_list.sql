create or replace function public.list_lokli_retailer_store_onboarding_documents(p_store_id uuid)
returns jsonb language plpgsql stable security definer set search_path=''
as $function$
declare v_actor uuid := (select auth.uid());
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if not exists(select 1 from public.store_memberships sm join public.organization_memberships om on om.organization_id=sm.organization_id and om.user_id=sm.user_id where sm.store_id=p_store_id and sm.user_id=v_actor and sm.status='active' and om.status='active' and sm.role in ('owner','admin','manager')) then
   raise exception 'Active store owner, admin or manager membership required' using errcode='42501';
 end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',d.id,'document_type',d.document_type,'storage_path',d.storage_path,'original_filename',d.original_filename,'mime_type',d.mime_type,'byte_size',d.byte_size,'review_status',d.review_status,'review_note',d.review_note,'uploaded_at',d.created_at) order by d.created_at desc) from private.company_store_onboarding_documents d where d.store_id=p_store_id),'[]'::jsonb);
end;
$function$;
revoke all on function public.list_lokli_retailer_store_onboarding_documents(uuid) from public,anon;
grant execute on function public.list_lokli_retailer_store_onboarding_documents(uuid) to authenticated;
