-- Freeze supplier adjustment-note evidence once linked, and prohibit
-- attachment changes after the note has left the issued state.
CREATE OR REPLACE FUNCTION private.attach_lokli_supplier_adjustment_note_document(
  p_note_id uuid,
  p_document_path text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
declare
  v_user_id uuid := (select auth.uid());
  v_note public.supplier_invoice_adjustment_notes%rowtype;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if p_document_path is null
     or p_document_path !~* '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.(pdf|jpg|jpeg|png|webp)$' then
    raise exception 'Invalid adjustment note document path' using errcode = '22023';
  end if;

  select * into v_note
  from public.supplier_invoice_adjustment_notes n
  where n.id = p_note_id
  for update;

  if not found then
    raise exception 'Adjustment note not found' using errcode = 'P0002';
  end if;

  if not exists (
    select 1
    from public.organization_memberships m
    where m.user_id = v_user_id
      and m.status = 'active'
      and m.role in ('owner','admin','manager')
      and m.organization_id in (v_note.supplier_organization_id, v_note.buyer_organization_id)
  ) then
    raise exception 'Not authorized to attach a document to this adjustment note' using errcode = '42501';
  end if;

  if v_note.status <> 'issued' then
    raise exception 'Documents can only be attached while the adjustment note is awaiting a response' using errcode = '22023';
  end if;

  if v_note.document_path is not null then
    raise exception 'An adjustment note document is already attached' using errcode = '22023';
  end if;

  if split_part(p_document_path, '/', 2) <> v_note.invoice_id::text
     or split_part(p_document_path, '/', 1) not in (
       v_note.supplier_organization_id::text,
       v_note.buyer_organization_id::text
     ) then
    raise exception 'Document path does not match this invoice and its parties' using errcode = '22023';
  end if;

  if not exists (
    select 1 from storage.objects o
    where o.bucket_id = 'supplier-adjustment-notes'
      and o.name = p_document_path
  ) then
    raise exception 'Uploaded document was not found in private storage' using errcode = 'P0002';
  end if;

  update public.supplier_invoice_adjustment_notes
  set document_path = p_document_path,
      updated_at = now()
  where id = p_note_id;
end;
$function$;

REVOKE ALL ON FUNCTION private.attach_lokli_supplier_adjustment_note_document(uuid,text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.attach_lokli_supplier_adjustment_note_document(uuid,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.attach_lokli_supplier_adjustment_note_document(
  p_note_id uuid,
  p_document_path text
)
RETURNS void
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
  SELECT private.attach_lokli_supplier_adjustment_note_document(p_note_id, p_document_path);
$function$;

REVOKE ALL ON FUNCTION public.attach_lokli_supplier_adjustment_note_document(uuid,text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.attach_lokli_supplier_adjustment_note_document(uuid,text) TO authenticated;
