-- Correct the adjustment-note attachment path regex. Production had an
-- over-escaped dot, which rejected valid UUID/UUID/UUID.pdf object paths.
alter table public.supplier_invoice_adjustment_notes
  drop constraint if exists supplier_adjustment_note_document_path_format;

alter table public.supplier_invoice_adjustment_notes
  add constraint supplier_adjustment_note_document_path_format
  check (
    document_path is null
    or document_path ~* '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.(pdf|jpg|jpeg|png|webp)$'
  );
