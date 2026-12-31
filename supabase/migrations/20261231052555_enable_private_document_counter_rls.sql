-- Align the private document-counter table's defense-in-depth RLS setting with Production.
-- The table remains inaccessible to anon/authenticated/service_role through direct grants;
-- owner-controlled SECURITY DEFINER routines retain their existing behavior.
ALTER TABLE private.lokli_document_counters ENABLE ROW LEVEL SECURITY;
