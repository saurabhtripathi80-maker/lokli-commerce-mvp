alter table public.supplier_invoice_adjustment_notes
  add column if not exists document_path text;

alter table public.supplier_invoice_adjustment_notes
  drop constraint if exists supplier_adjustment_note_document_path_format;

alter table public.supplier_invoice_adjustment_notes
  add constraint supplier_adjustment_note_document_path_format
  check (
    document_path is null
    or document_path ~* '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\\.(pdf|jpg|jpeg|png|webp)$'
  );

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'supplier-adjustment-notes',
  'supplier-adjustment-notes',
  false,
  10485760,
  array['application/pdf','image/jpeg','image/png','image/webp']::text[]
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists supplier_adjustment_note_documents_party_read on storage.objects;
create policy supplier_adjustment_note_documents_party_read
on storage.objects
for select
to authenticated
using (
  bucket_id = 'supplier-adjustment-notes'
  and array_length(storage.foldername(name), 1) = 2
  and exists (
    select 1
    from public.purchase_supplier_invoices i
    join public.purchase_orders po on po.id = i.purchase_order_id
    where i.id = (storage.foldername(name))[2]::uuid
      and (
        (
          po.supplier_organization_id = (storage.foldername(name))[1]::uuid
          and private.is_lokli_org_member(po.supplier_organization_id, 'supplier')
        )
        or
        (
          po.buyer_organization_id = (storage.foldername(name))[1]::uuid
          and private.is_lokli_org_member(po.buyer_organization_id, 'retailer')
        )
      )
  )
);

drop policy if exists supplier_adjustment_note_documents_party_upload on storage.objects;
create policy supplier_adjustment_note_documents_party_upload
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'supplier-adjustment-notes'
  and array_length(storage.foldername(name), 1) = 2
  and lower(storage.extension(name)) in ('pdf','jpg','jpeg','png','webp')
  and (
    exists (
      select 1
      from public.purchase_supplier_invoices i
      join public.purchase_orders po on po.id = i.purchase_order_id
      where i.id = (storage.foldername(name))[2]::uuid
        and po.supplier_organization_id = (storage.foldername(name))[1]::uuid
        and private.is_lokli_org_member(po.supplier_organization_id, 'supplier')
    )
    or
    exists (
      select 1
      from public.purchase_supplier_invoices i
      join public.purchase_orders po on po.id = i.purchase_order_id
      where i.id = (storage.foldername(name))[2]::uuid
        and po.buyer_organization_id = (storage.foldername(name))[1]::uuid
        and private.is_lokli_org_member(po.buyer_organization_id, 'retailer')
    )
  )
);

create or replace function private.attach_lokli_supplier_adjustment_note_document(
  p_note_id uuid,
  p_document_path text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_note public.supplier_invoice_adjustment_notes%rowtype;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if p_document_path is null
     or p_document_path !~* '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\\.(pdf|jpg|jpeg|png|webp)$' then
    raise exception 'Invalid adjustment note document path';
  end if;

  select * into v_note
  from public.supplier_invoice_adjustment_notes n
  where n.id = p_note_id
  for update;

  if not found then
    raise exception 'Adjustment note not found';
  end if;

  if not exists (
    select 1
    from public.organization_memberships m
    where m.user_id = v_user_id
      and m.status = 'active'
      and m.role in ('owner','admin','manager')
      and m.organization_id in (v_note.supplier_organization_id, v_note.buyer_organization_id)
  ) then
    raise exception 'Not authorized to attach a document to this adjustment note';
  end if;

  if split_part(p_document_path, '/', 2) <> v_note.invoice_id::text
     or split_part(p_document_path, '/', 1) not in (
       v_note.supplier_organization_id::text,
       v_note.buyer_organization_id::text
     ) then
    raise exception 'Document path does not match this invoice and its parties';
  end if;

  if not exists (
    select 1 from storage.objects o
    where o.bucket_id = 'supplier-adjustment-notes'
      and o.name = p_document_path
  ) then
    raise exception 'Uploaded document was not found in private storage';
  end if;

  update public.supplier_invoice_adjustment_notes
  set document_path = p_document_path,
      updated_at = now()
  where id = p_note_id;
end;
$$;

revoke all on function private.attach_lokli_supplier_adjustment_note_document(uuid,text) from public, anon, authenticated;
grant execute on function private.attach_lokli_supplier_adjustment_note_document(uuid,text) to authenticated;

create or replace function public.attach_lokli_supplier_adjustment_note_document(
  p_note_id uuid,
  p_document_path text
)
returns void
language sql
security invoker
set search_path = ''
as $$
  select private.attach_lokli_supplier_adjustment_note_document(p_note_id, p_document_path);
$$;

revoke all on function public.attach_lokli_supplier_adjustment_note_document(uuid,text) from public, anon;
grant execute on function public.attach_lokli_supplier_adjustment_note_document(uuid,text) to authenticated;
