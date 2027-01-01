begin;
select plan(4);
select ok(
  has_function_privilege('authenticated','public.update_lokli_supplier_recall_status(uuid,text)','EXECUTE'),
  'authenticated supplier workflow can update recall status'
);
select ok(
  not has_function_privilege('anon','public.update_lokli_supplier_recall_status(uuid,text)','EXECUTE'),
  'anonymous users cannot update recall status'
);
select ok(
  position('if p_action=''resolve'' and exists' in pg_get_functiondef('public.update_lokli_supplier_recall_status(uuid,text)'::regprocedure)) > 0,
  'resolving a recall requires every affected lot to be returned or cleared'
);
select ok(
  position('if p_action=''resolve'' and exists' in pg_get_functiondef('public.update_lokli_supplier_recall_status(uuid,text)'::regprocedure))
    < position('update public.supplier_product_recalls' in pg_get_functiondef('public.update_lokli_supplier_recall_status(uuid,text)'::regprocedure)),
  'the affected-lot completion guard runs before the recall status is changed'
);
select * from finish();
rollback;
