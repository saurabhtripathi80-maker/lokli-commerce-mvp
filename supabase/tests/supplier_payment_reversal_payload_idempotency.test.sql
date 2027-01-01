begin;

select plan(14);

select ok(
  position('v_existing.payment_idisdistinctfromp_payment_id' in regexp_replace(lower(pg_get_functiondef('private.record_lokli_supplier_invoice_payment_reversal(uuid,bigint,text,text,uuid)'::regprocedure)),'[[:space:]]+','','g'))>0,
  'reversal replay binds the original payment'
);
select ok(
  position('v_existing.invoice_idisdistinctfromv_invoice.id' in regexp_replace(lower(pg_get_functiondef('private.record_lokli_supplier_invoice_payment_reversal(uuid,bigint,text,text,uuid)'::regprocedure)),'[[:space:]]+','','g'))>0,
  'reversal replay binds the original invoice'
);
select ok(
  position('v_existing.amount_paiseisdistinctfromp_amount_paise' in regexp_replace(lower(pg_get_functiondef('private.record_lokli_supplier_invoice_payment_reversal(uuid,bigint,text,text,uuid)'::regprocedure)),'[[:space:]]+','','g'))>0,
  'reversal replay rejects a changed amount'
);
select ok(
  position('v_existing.reasonisdistinctfromleft(btrim(p_reason),500)' in regexp_replace(lower(pg_get_functiondef('private.record_lokli_supplier_invoice_payment_reversal(uuid,bigint,text,text,uuid)'::regprocedure)),'[[:space:]]+','','g'))>0,
  'reversal replay rejects a changed reason'
);
select ok(
  position('v_existing.reversal_reference_numberisdistinctfrom' in regexp_replace(lower(pg_get_functiondef('private.record_lokli_supplier_invoice_payment_reversal(uuid,bigint,text,text,uuid)'::regprocedure)),'[[:space:]]+','','g'))>0,
  'reversal replay rejects a changed reference'
);
select ok(
  position('v_existing.reversed_byisdistinctfrom(selectauth.uid())' in regexp_replace(lower(pg_get_functiondef('private.record_lokli_supplier_invoice_payment_reversal(uuid,bigint,text,text,uuid)'::regprocedure)),'[[:space:]]+','','g'))>0,
  'reversal replay binds the original actor'
);
select ok(
  position('reversal exceeds the unreversed amount' in lower(pg_get_functiondef('private.record_lokli_supplier_invoice_payment_reversal(uuid,bigint,text,text,uuid)'::regprocedure)))>0,
  'reversal continues to enforce the unreversed payment cap'
);
select ok(
  position('private.has_org_role' in lower(pg_get_functiondef('private.record_lokli_supplier_invoice_payment_reversal(uuid,bigint,text,text,uuid)'::regprocedure)))>0,
  'reversal continues to require retailer owner/admin authorization'
);

select ok(
  (select prosecdef and coalesce(proconfig,'{}') @> array['search_path=""']
   from pg_proc where oid='private.record_lokli_supplier_invoice_payment_reversal(uuid,bigint,text,text,uuid)'::regprocedure),
  'private reversal implementation remains SECURITY DEFINER with an empty search_path'
);
select ok(
  (select not prosecdef and coalesce(proconfig,'{}') @> array['search_path=""']
   from pg_proc where oid='public.record_lokli_supplier_invoice_payment_reversal(uuid,bigint,text,text,uuid)'::regprocedure),
  'public reversal wrapper remains SECURITY INVOKER with an empty search_path'
);
select ok(
  not has_function_privilege('anon','public.record_lokli_supplier_invoice_payment_reversal(uuid,bigint,text,text,uuid)','execute')
  and has_function_privilege('authenticated','public.record_lokli_supplier_invoice_payment_reversal(uuid,bigint,text,text,uuid)','execute'),
  'public reversal RPC remains authenticated-only'
);
select ok(
  not has_function_privilege('anon','private.record_lokli_supplier_invoice_payment_reversal(uuid,bigint,text,text,uuid)','execute')
  and has_function_privilege('authenticated','private.record_lokli_supplier_invoice_payment_reversal(uuid,bigint,text,text,uuid)','execute'),
  'private reversal implementation is not executable by anon'
);
select ok(
  (select relrowsecurity from pg_class where oid='public.purchase_supplier_invoice_payment_reversals'::regclass),
  'payment reversal ledger keeps row-level security enabled'
);
select ok(
  not has_table_privilege('authenticated','public.purchase_supplier_invoice_payment_reversals','insert')
  and not has_table_privilege('authenticated','public.purchase_supplier_invoice_payment_reversals','update')
  and not has_table_privilege('authenticated','public.purchase_supplier_invoice_payment_reversals','delete'),
  'authenticated users cannot mutate reversal ledger rows directly'
);

select * from finish();
rollback;
