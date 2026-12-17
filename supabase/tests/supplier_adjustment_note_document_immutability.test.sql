begin;

select plan(5);

select ok(
  position('v_note.status <> ''issued''' in pg_get_functiondef('private.attach_lokli_supplier_adjustment_note_document(uuid,text)'::regprocedure))>0,
  'attachment RPC only permits a note awaiting response'
);
select ok(
  position('v_note.document_path is not null' in pg_get_functiondef('private.attach_lokli_supplier_adjustment_note_document(uuid,text)'::regprocedure))>0,
  'attachment RPC refuses to replace an existing document'
);
select ok(
  position('for update' in pg_get_functiondef('private.attach_lokli_supplier_adjustment_note_document(uuid,text)'::regprocedure))>0,
  'note row remains locked while attachment state is checked'
);
select ok(
  has_function_privilege('anon','private.attach_lokli_supplier_adjustment_note_document(uuid,text)','EXECUTE')=false
  and has_function_privilege('authenticated','private.attach_lokli_supplier_adjustment_note_document(uuid,text)','EXECUTE')=true,
  'private attachment RPC remains authenticated-only'
);
select ok(
  has_function_privilege('anon','public.attach_lokli_supplier_adjustment_note_document(uuid,text)','EXECUTE')=false
  and has_function_privilege('authenticated','public.attach_lokli_supplier_adjustment_note_document(uuid,text)','EXECUTE')=true,
  'public invoker wrapper retains authenticated-only access'
);

select * from finish();
rollback;
