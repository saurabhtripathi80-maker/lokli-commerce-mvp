begin;

select plan(8);

select ok(
 position('select * into v_existing' in lower(pg_get_functiondef('public.record_lokli_order_payment_collection(uuid,bigint,text,text,uuid)'::regprocedure))) <
 position('if v_order.payment_status<>' in lower(pg_get_functiondef('public.record_lokli_order_payment_collection(uuid,bigint,text,text,uuid)'::regprocedure))),
 'duplicate COD request is resolved before the new-collection cod_due guard'
);
select ok(
 position('v_existing.received_by is distinct from v_user_id' in lower(pg_get_functiondef('public.record_lokli_order_payment_collection(uuid,bigint,text,text,uuid)'::regprocedure)))>0,
 'COD idempotent replay is bound to the original cashier'
);
select ok(
 position('v_existing.request_fingerprint' in lower(pg_get_functiondef('public.record_lokli_order_payment_collection(uuid,bigint,text,text,uuid)'::regprocedure)))>0
 and position('v_existing.amount_paise<>p_amount_paise' in lower(pg_get_functiondef('public.record_lokli_order_payment_collection(uuid,bigint,text,text,uuid)'::regprocedure)))>0,
 'COD replay validates original amount and request fingerprint'
);
select ok(
 position('v_existing.payment_method<>v_method' in lower(pg_get_functiondef('public.record_lokli_order_payment_collection(uuid,bigint,text,text,uuid)'::regprocedure)))>0
 and position('v_existing.reference_note' in lower(pg_get_functiondef('public.record_lokli_order_payment_collection(uuid,bigint,text,text,uuid)'::regprocedure)))>0,
 'COD replay validates original payment method and reference'
);
select ok(
 position('for update' in lower(pg_get_functiondef('public.record_lokli_order_payment_collection(uuid,bigint,text,text,uuid)'::regprocedure)))>0
 and position('private.has_store_permission' in lower(pg_get_functiondef('public.record_lokli_order_payment_collection(uuid,bigint,text,text,uuid)'::regprocedure)))>0,
 'COD collection retains order row lock and store POS permission'
);
select ok(
 position('if v_order.payment_status<>' in lower(pg_get_functiondef('public.record_lokli_order_payment_collection(uuid,bigint,text,text,uuid)'::regprocedure)))>0
 and position('This order is not awaiting COD collection' in pg_get_functiondef('public.record_lokli_order_payment_collection(uuid,bigint,text,text,uuid)'::regprocedure))>0,
 'new COD collections still require cod_due status'
);
select ok(
 position('update public.store_orders set payment_status=''paid''' in lower(pg_get_functiondef('public.record_lokli_order_payment_collection(uuid,bigint,text,text,uuid)'::regprocedure)))>0,
 'final successful collection still marks the order paid'
);
select ok(
 has_function_privilege('authenticated','public.record_lokli_order_payment_collection(uuid,bigint,text,text,uuid)','EXECUTE')
 and not has_function_privilege('anon','public.record_lokli_order_payment_collection(uuid,bigint,text,text,uuid)','EXECUTE'),
 'COD collection RPC remains authenticated-only'
);

select * from finish();
rollback;
