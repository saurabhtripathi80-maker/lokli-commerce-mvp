begin;

select plan(8);

select ok(
 position('v_existing.created_by is distinct from auth.uid()' in pg_get_functiondef('public.record_lokli_khata_credit(uuid,uuid,bigint,date,text,text,uuid,boolean)'::regprocedure))>0,
 'Khata credit retry is bound to the original creating actor'
);
select ok(
 position('v_existing.note is distinct from v_normalized_note' in pg_get_functiondef('public.record_lokli_khata_credit(uuid,uuid,bigint,date,text,text,uuid,boolean)'::regprocedure))>0,
 'Khata credit retry validates the normalized audit note'
);
select ok(
 position('v_existing.created_by is distinct from auth.uid()' in pg_get_functiondef('public.record_lokli_khata_repayment(uuid,uuid,bigint,text,text,text,uuid)'::regprocedure))>0,
 'Khata repayment retry is bound to the original collecting actor'
);
select ok(
 position('v_existing.note is distinct from v_normalized_note' in pg_get_functiondef('public.record_lokli_khata_repayment(uuid,uuid,bigint,text,text,text,uuid)'::regprocedure))>0,
 'Khata repayment retry validates the normalized audit note'
);
select ok(
 position('pg_advisory_xact_lock' in pg_get_functiondef('public.record_lokli_khata_credit(uuid,uuid,bigint,date,text,text,uuid,boolean)'::regprocedure))>0
 and position('for update' in lower(pg_get_functiondef('public.record_lokli_khata_credit(uuid,uuid,bigint,date,text,text,uuid,boolean)'::regprocedure)))>0,
 'Khata credit retains serialized per-customer credit-limit enforcement'
);
select ok(
 position('order by t.due_date asc,t.created_at asc,t.id' in lower(pg_get_functiondef('public.record_lokli_khata_repayment(uuid,uuid,bigint,text,text,text,uuid)'::regprocedure)))>0
 and position('khata_repayment_allocations' in pg_get_functiondef('public.record_lokli_khata_repayment(uuid,uuid,bigint,text,text,text,uuid)'::regprocedure))>0,
 'Khata repayment retains FIFO allocation across open credit entries'
);
select ok(
 has_function_privilege('authenticated','public.record_lokli_khata_credit(uuid,uuid,bigint,date,text,text,uuid,boolean)','EXECUTE')
 and not has_function_privilege('anon','public.record_lokli_khata_credit(uuid,uuid,bigint,date,text,text,uuid,boolean)','EXECUTE')
 and has_function_privilege('authenticated','public.record_lokli_khata_repayment(uuid,uuid,bigint,text,text,text,uuid)','EXECUTE')
 and not has_function_privilege('anon','public.record_lokli_khata_repayment(uuid,uuid,bigint,text,text,text,uuid)','EXECUTE'),
 'Khata mutation RPCs remain authenticated-only'
);
select ok(
 position('private.has_store_permission(p_store_id,' in pg_get_functiondef('public.record_lokli_khata_credit(uuid,uuid,bigint,date,text,text,uuid,boolean)'::regprocedure))>0
 and position('private.has_store_permission(p_store_id,' in pg_get_functiondef('public.record_lokli_khata_repayment(uuid,uuid,bigint,text,text,text,uuid)'::regprocedure))>0,
 'Both Khata mutation RPCs retain store-scoped permission checks'
);

select * from finish();
rollback;
