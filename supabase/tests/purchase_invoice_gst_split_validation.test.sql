begin;

select plan(4);

select ok(
 position('if abs(v_cgst+v_sgst+v_igst-v_line_tax)>1' in lower(pg_get_functiondef('public.review_lokli_purchase_invoice(uuid,text,jsonb,text)'::regprocedure)))>0,
 'invoice approval requires GST components to reconcile with calculated line GST'
);
select ok(
 position('if (v_cgst+v_sgst+v_igst)>0 and abs' in lower(pg_get_functiondef('public.review_lokli_purchase_invoice(uuid,text,jsonb,text)'::regprocedure)))=0,
 'invoice approval no longer bypasses GST split validation when all components are zero'
);
select ok(
 position('if abs(v_cgst+v_sgst+v_igst-v_tax)>1' in lower(pg_get_functiondef('public.convert_lokli_purchase_invoice_to_grn(uuid,uuid)'::regprocedure)))>0,
 'GRN conversion independently requires GST components to reconcile'
);
select ok(
 position('if (v_cgst+v_sgst+v_igst)>0 and abs' in lower(pg_get_functiondef('public.convert_lokli_purchase_invoice_to_grn(uuid,uuid)'::regprocedure)))=0,
 'GRN conversion no longer bypasses GST split validation when all components are zero'
);

select * from finish();
rollback;
