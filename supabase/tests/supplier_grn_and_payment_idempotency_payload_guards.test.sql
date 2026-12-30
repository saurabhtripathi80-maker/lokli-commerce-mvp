begin;
select plan(14);

select ok(
  exists(select 1 from information_schema.columns where table_schema='public' and table_name='purchase_goods_receipts' and column_name='request_fingerprint'),
  'GRN receipt stores the request fingerprint'
);
select has_function('private','receive_lokli_purchase_order',array['uuid','uuid','uuid','jsonb','text']);
select ok(
  position('v_request_fingerprint := md5(' in pg_get_functiondef('private.receive_lokli_purchase_order(uuid,uuid,uuid,jsonb,text)'::regprocedure)) > 0,
  'GRN request fingerprint includes the submitted request payload'
);
select ok(
  position('gr.request_fingerprint=v_request_fingerprint' in pg_get_functiondef('private.receive_lokli_purchase_order(uuid,uuid,uuid,jsonb,text)'::regprocedure)) > 0,
  'GRN idempotent replay requires an exact request fingerprint'
);
select ok(
  position('gr.received_by=(select auth.uid())' in pg_get_functiondef('private.receive_lokli_purchase_order(uuid,uuid,uuid,jsonb,text)'::regprocedure)) > 0,
  'GRN replay is restricted to the original receiving user'
);
select ok(
  position('request_fingerprint)' in pg_get_functiondef('private.receive_lokli_purchase_order(uuid,uuid,uuid,jsonb,text)'::regprocedure)) > 0,
  'new GRN rows persist their request fingerprint'
);

select has_function('private','record_lokli_supplier_invoice_payment',array['uuid','bigint','text','date','text','text','uuid']);
select ok(
  position('v_existing.amount_paise is distinct from p_amount_paise' in pg_get_functiondef('private.record_lokli_supplier_invoice_payment(uuid,bigint,text,date,text,text,uuid)'::regprocedure)) > 0,
  'payment replay validates amount'
);
select ok(
  position('v_existing.payment_method is distinct from p_payment_method' in pg_get_functiondef('private.record_lokli_supplier_invoice_payment(uuid,bigint,text,date,text,text,uuid)'::regprocedure)) > 0
  and position('v_existing.payment_date is distinct from p_payment_date' in pg_get_functiondef('private.record_lokli_supplier_invoice_payment(uuid,bigint,text,date,text,text,uuid)'::regprocedure)) > 0,
  'payment replay validates method and date'
);
select ok(
  position('v_existing.reference_number is distinct from nullif(btrim(p_reference_number)' in pg_get_functiondef('private.record_lokli_supplier_invoice_payment(uuid,bigint,text,date,text,text,uuid)'::regprocedure)) > 0
  and position('v_existing.note is distinct from left(coalesce(p_note' in pg_get_functiondef('private.record_lokli_supplier_invoice_payment(uuid,bigint,text,date,text,text,uuid)'::regprocedure)) > 0,
  'payment replay validates reference and note'
);
select ok(
  position('v_existing.recorded_by is distinct from (select auth.uid())' in pg_get_functiondef('private.record_lokli_supplier_invoice_payment(uuid,bigint,text,date,text,text,uuid)'::regprocedure)) > 0,
  'payment replay is restricted to the original recording user'
);
select ok(
  not has_function_privilege('anon','public.record_lokli_supplier_invoice_payment(uuid,bigint,text,date,text,text,uuid)','execute')
  and has_function_privilege('authenticated','public.record_lokli_supplier_invoice_payment(uuid,bigint,text,date,text,text,uuid)','execute'),
  'supplier payment RPC remains authenticated-only'
);


select ok(
  position('sum(r.amount_paise)' in pg_get_functiondef('private.record_lokli_supplier_invoice_payment(uuid,bigint,text,date,text,text,uuid)'::regprocedure))>0,
  'payment ledger reconciliation subtracts reversed amounts before allowing retries or new payments'
);


select ok(
  position('sum(r.amount_paise)' in pg_get_functiondef('public.send_lokli_supplier_invoice_reminder(uuid,text)'::regprocedure))>0,
  'supplier payment reminder reconciles the net ledger after payment reversals'
);

select * from finish();
rollback;
