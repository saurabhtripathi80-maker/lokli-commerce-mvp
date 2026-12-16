begin;

select plan(4);

select ok(
  position('ri.dispatch_item_id=ii.dispatch_item_id' in regexp_replace(lower(pg_get_functiondef('private.review_lokli_supplier_tax_invoice(uuid,text,text)'::regprocedure)),'[[:space:]]+','','g'))>0,
  'invoice review joins receipt lines to the exact dispatch item'
);
select ok(
  position('where dispatch_id=v_invoice.dispatch_id' in regexp_replace(lower(pg_get_functiondef('private.review_lokli_supplier_tax_invoice(uuid,text,text)'::regprocedure)),'[[:space:]]+','','g'))>0,
  'invoice review restricts receipt rows to the invoice dispatch'
);
select ok(
  position('group by ii.dispatch_item_id,ii.purchase_order_item_id,ii.invoiced_quantity' in regexp_replace(lower(pg_get_functiondef('private.review_lokli_supplier_tax_invoice(uuid,text,text)'::regprocedure)),'[[:space:]]+','','g'))>0,
  'accepted quantities are grouped per dispatch item'
);
select ok(
  position('only invoice acceptance is supported here' in lower(pg_get_functiondef('private.review_lokli_supplier_tax_invoice(uuid,text,text)'::regprocedure)))>0,
  'invoice disputes remain on the dedicated dispute workflow'
);

select * from finish();
rollback;
