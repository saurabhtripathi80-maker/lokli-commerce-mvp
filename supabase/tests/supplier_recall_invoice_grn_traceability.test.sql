begin;
select plan(5);
select ok(
  has_function_privilege('authenticated','public.create_lokli_supplier_product_recall(uuid,uuid,text,text,text,text,text)','EXECUTE'),
  'authenticated supplier users can create a recall through the guarded RPC'
);
select ok(
  not has_function_privilege('anon','public.create_lokli_supplier_product_recall(uuid,uuid,text,text,text,text,text)','EXECUTE'),
  'anonymous users cannot create supplier recalls'
);
select ok(
  position('purchase_invoice_grn_items' in pg_get_functiondef('public.create_lokli_supplier_product_recall(uuid,uuid,text,text,text,text,text)'::regprocedure)) > 0,
  'recall traceability includes OCR invoice GRN inventory batches'
);
select ok(
  position('regexp_replace(upper(ig.supplier_gstin)' in pg_get_functiondef('public.create_lokli_supplier_product_recall(uuid,uuid,text,text,text,text,text)'::regprocedure)) > 0,
  'OCR invoice GRN batches are attributed only by exact normalized supplier GSTIN'
);
select ok(
  position('[[:space:]]' in pg_get_functiondef('public.create_lokli_supplier_product_recall(uuid,uuid,text,text,text,text,text)'::regprocedure)) > 0,
  'OCR supplier GSTIN matching strips all whitespace before exact comparison'
);
select * from finish();
rollback;
