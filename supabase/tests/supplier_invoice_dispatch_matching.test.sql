begin;

select plan(3);

-- The invoice review must bind accepted quantities to the exact dispatch item,
-- not aggregate all GRNs for the parent PO item.
select ok(
  position('ri.dispatch_item_id=ii.dispatch_item_id' in regexp_replace(lower(pg_get_functiondef('private.review_lokli_supplier_tax_invoice(uuid,text,text)'::regprocedure)),'\\s','','g'))>0,
  'supplier invoice review joins GRN receipt lines by exact dispatch item'
);
select ok(
  position('where dispatch_id=v_invoice.dispatch_id' in regexp_replace(lower(pg_get_functiondef('private.review_lokli_supplier_tax_invoice(uuid,text,text)'::regprocedure)),'\\s+','','g'))>0,
  'supplier invoice review restricts receipt rows to the invoice dispatch'
);
select ok(
  position('group by ii.dispatch_item_id,ii.purchase_order_item_id,ii.invoiced_quantity' in regexp_replace(lower(pg_get_functiondef('private.review_lokli_supplier_tax_invoice(uuid,text,text)'::regprocedure)),'\\s+','','g'))>0,
  'supplier invoice accepted quantity is grouped per dispatch item'
);

select * from finish();
rollback;
