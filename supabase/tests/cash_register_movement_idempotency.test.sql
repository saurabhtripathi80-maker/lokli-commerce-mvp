BEGIN;

SELECT plan(6);

SELECT ok(
  position('v_row.direction is distinct from p_direction' in pg_get_functiondef('public.record_lokli_cash_register_movement(uuid,text,bigint,text,uuid)'::regprocedure)) > 0,
  'cash movement retry validates the original direction'
);

SELECT ok(
  position('v_row.amount_paise is distinct from p_amount_paise' in pg_get_functiondef('public.record_lokli_cash_register_movement(uuid,text,bigint,text,uuid)'::regprocedure)) > 0,
  'cash movement retry validates the original amount'
);

SELECT ok(
  position('v_row.reason is distinct from btrim(p_reason)' in pg_get_functiondef('public.record_lokli_cash_register_movement(uuid,text,bigint,text,uuid)'::regprocedure)) > 0,
  'cash movement retry validates the original reason'
);

SELECT ok(
  position('v_row.recorded_by is distinct from v_uid' in pg_get_functiondef('public.record_lokli_cash_register_movement(uuid,text,bigint,text,uuid)'::regprocedure)) > 0
  and position('v_row.store_id is distinct from v_shift.store_id' in pg_get_functiondef('public.record_lokli_cash_register_movement(uuid,text,bigint,text,uuid)'::regprocedure)) > 0,
  'cash movement retry validates actor and store scope'
);

SELECT ok(
  position('Request ID has already been used for a different cash movement' in pg_get_functiondef('public.record_lokli_cash_register_movement(uuid,text,bigint,text,uuid)'::regprocedure)) > 0,
  'mismatched idempotency-key reuse is rejected'
);

SELECT ok(
  has_function_privilege('anon','public.record_lokli_cash_register_movement(uuid,text,bigint,text,uuid)','EXECUTE') = false
  AND has_function_privilege('authenticated','public.record_lokli_cash_register_movement(uuid,text,bigint,text,uuid)','EXECUTE') = true,
  'cash movement RPC remains authenticated-only'
);

SELECT * FROM finish();
ROLLBACK;
