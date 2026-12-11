begin;

select plan(8);

select ok(
 position('select * into v_existing' in lower(pg_get_functiondef('public.record_lokli_pos_payment_refund(uuid,bigint,text,text,text,uuid)'::regprocedure))) <
 position('v_order.payment_status not in' in lower(pg_get_functiondef('public.record_lokli_pos_payment_refund(uuid,bigint,text,text,text,uuid)'::regprocedure))),
 'duplicate refund replay is resolved before the new-refund order-status guard'
);
select ok(
 position('v_existing.recorded_by is distinct from v_user_id' in lower(pg_get_functiondef('public.record_lokli_pos_payment_refund(uuid,bigint,text,text,text,uuid)'::regprocedure)))>0,
 'refund idempotent replay is bound to the original cashier'
);
select ok(
 position('v_existing.payment_id<>p_payment_id' in lower(pg_get_functiondef('public.record_lokli_pos_payment_refund(uuid,bigint,text,text,text,uuid)'::regprocedure)))>0
 and position('v_existing.request_fingerprint<>v_fingerprint' in lower(pg_get_functiondef('public.record_lokli_pos_payment_refund(uuid,bigint,text,text,text,uuid)'::regprocedure)))>0,
 'refund replay validates the original payment and complete refund fingerprint'
);
select ok(
 position('for update' in lower(pg_get_functiondef('public.record_lokli_pos_payment_refund(uuid,bigint,text,text,text,uuid)'::regprocedure)))>0
 and position('private.has_store_permission' in lower(pg_get_functiondef('public.record_lokli_pos_payment_refund(uuid,bigint,text,text,text,uuid)'::regprocedure)))>0,
 'refund RPC retains payment/order row locks and store-scoped refund permission'
);
select ok(
 position('v_order.payment_status not in (' in lower(pg_get_functiondef('public.record_lokli_pos_payment_refund(uuid,bigint,text,text,text,uuid)'::regprocedure)))>0
 and position('paid' in lower(pg_get_functiondef('public.record_lokli_pos_payment_refund(uuid,bigint,text,text,text,uuid)'::regprocedure)))>0
 and position('partially_refunded' in lower(pg_get_functiondef('public.record_lokli_pos_payment_refund(uuid,bigint,text,text,text,uuid)'::regprocedure)))>0,
 'new online-order refunds still require paid or partially-refunded status'
);
select ok(
 position('v_order_refunded>=v_order_paid' in lower(pg_get_functiondef('public.record_lokli_pos_payment_refund(uuid,bigint,text,text,text,uuid)'::regprocedure)))>0
 and position('then ''refunded'' else ''partially_refunded''' in lower(pg_get_functiondef('public.record_lokli_pos_payment_refund(uuid,bigint,text,text,text,uuid)'::regprocedure)))>0,
 'full order refunds still transition the order to refunded'
);
select ok(
 has_function_privilege('authenticated','public.record_lokli_pos_payment_refund(uuid,bigint,text,text,text,uuid)','EXECUTE')
 and not has_function_privilege('anon','public.record_lokli_pos_payment_refund(uuid,bigint,text,text,text,uuid)','EXECUTE'),
 'refund RPC remains authenticated-only'
);
select ok(
 exists(select 1 from pg_trigger where tgrelid='public.pos_payment_refunds'::regclass and tgname='require_open_cash_shift_payment_refunds' and not tgisinternal),
 'cash refunds remain protected by the open-shift trigger'
);

select * from finish();
rollback;
