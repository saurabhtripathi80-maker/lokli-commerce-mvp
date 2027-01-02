create or replace function public.admin_review_lokli_supplier_document(
  p_document_id uuid,
  p_review_status text,
  p_review_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_before public.supplier_onboarding_documents%rowtype;
  v_after public.supplier_onboarding_documents%rowtype;
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if not private.has_platform_dispute_permission(v_actor, 'platform.supplier.manage') then
    raise exception 'Supplier management permission required' using errcode = '42501';
  end if;
  if p_review_status not in ('pending', 'verified', 'rejected') then
    raise exception 'Invalid document review status' using errcode = '22023';
  end if;

  select * into v_before
  from public.supplier_onboarding_documents
  where id = p_document_id
  for update;

  if not found then
    raise exception 'Supplier document not found' using errcode = 'P0002';
  end if;

  update public.supplier_onboarding_documents
  set review_status = p_review_status,
      review_note = nullif(btrim(coalesce(p_review_note, '')), ''),
      reviewed_by = v_actor,
      reviewed_at = now()
  where id = p_document_id
  returning * into v_after;

  insert into private.company_admin_audit_events(
    actor_user_id, action, reason, before_state, after_state
  )
  values (
    v_actor,
    'company_admin.supplier.document_reviewed',
    coalesce(nullif(btrim(p_review_note), ''), 'Supplier document review status updated'),
    jsonb_build_object('document_id', v_before.id,
      'supplier_organization_id', v_before.supplier_organization_id,
      'review_status', v_before.review_status, 'review_note', v_before.review_note),
    jsonb_build_object('document_id', v_after.id,
      'supplier_organization_id', v_after.supplier_organization_id,
      'review_status', v_after.review_status, 'review_note', v_after.review_note)
  );

  return jsonb_build_object(
    'id', v_after.id, 'review_status', v_after.review_status, 'reviewed_at', v_after.reviewed_at
  );
end;
$function$;

revoke all on function public.admin_review_lokli_supplier_document(uuid, text, text) from public, anon;
grant execute on function public.admin_review_lokli_supplier_document(uuid, text, text) to authenticated;
