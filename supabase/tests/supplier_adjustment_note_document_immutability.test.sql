BEGIN;

SELECT plan(5);

SELECT ok(
  position('v_note.status <> ''issued''' in pg_get_functiondef('private.attach_lokli_supplier_adjustment_note_document(uuid,text)'::regprocedure)) > 0,
  'attachment RPC only permits a note that is awaiting response'
);

SELECT ok(
  position('v_note.document_path is not null' in pg_get_functiondef('private.attach_lokli_supplier_adjustment_note_document(uuid,text)'::regprocedure)) > 0,
  'attachment RPC refuses to replace an already linked document'
);

SELECT ok(
  position('for update' in pg_get_functiondef('private.attach_lokli_supplier_adjustment_note_document(uuid,text)'::regprocedure)) > 0,
  'note row remains locked while attachment state is checked and updated'
);

SELECT ok(
  has_function_privilege('anon','private.attach_lokli_supplier_adjustment_note_document(uuid,text)','EXECUTE') = false
  AND has_function_privilege('authenticated','private.attach_lokli_supplier_adjustment_note_document(uuid,text)','EXECUTE') = true,
  'private attachment RPC remains unavailable to anon and available to authenticated'
);

SELECT ok(
  has_function_privilege('anon','public.attach_lokli_supplier_adjustment_note_document(uuid,text)','EXECUTE') = false
  AND has_function_privilege('authenticated','public.attach_lokli_supplier_adjustment_note_document(uuid,text)','EXECUTE') = true,
  'public invoker wrapper retains authenticated-only access'
);

SELECT * FROM finish();
ROLLBACK;
