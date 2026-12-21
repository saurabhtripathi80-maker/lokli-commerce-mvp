begin;
select plan(8);

select ok(
  exists(select 1 from information_schema.columns where table_schema='public' and table_name='purchase_invoice_grns' and column_name='request_fingerprint'),
  'purchase invoice GRN stores the request fingerprint'
);
select has_function('public','convert_lokli_purchase_invoice_to_grn',array['uuid','uuid']);
select ok(
 position('v_request_fingerprint := md5(' in pg_get_functiondef('public.convert_lokli_purchase_invoice_to_grn(uuid,uuid)'::regprocedure))>0,
 'invoice conversion fingerprint includes the intake and reviewed invoice'
);
select ok(
 position('v_existing.intake_id is distinct from p_intake_id' in pg_get_functiondef('public.convert_lokli_purchase_invoice_to_grn(uuid,uuid)'::regprocedure))>0,
 'idempotent replay validates the original invoice intake'
);
select ok(
 position('v_existing.store_id is distinct from v_intake.store_id' in pg_get_functiondef('public.convert_lokli_purchase_invoice_to_grn(uuid,uuid)'::regprocedure))>0,
 'idempotent replay validates the receiving store'
);
select ok(
 position('v_existing.received_by is distinct from v_user' in pg_get_functiondef('public.convert_lokli_purchase_invoice_to_grn(uuid,uuid)'::regprocedure))>0,
 'idempotent replay validates the original receiving user'
);
select ok(
 position('v_existing.request_fingerprint is distinct from v_request_fingerprint' in pg_get_functiondef('public.convert_lokli_purchase_invoice_to_grn(uuid,uuid)'::regprocedure))>0,
 'idempotent replay rejects a changed invoice conversion payload'
);
select ok(
 not has_function_privilege('anon','public.convert_lokli_purchase_invoice_to_grn(uuid,uuid)','execute')
 and has_function_privilege('authenticated','public.convert_lokli_purchase_invoice_to_grn(uuid,uuid)','execute'),
 'invoice conversion remains authenticated-only'
);

select * from finish();
rollback;
