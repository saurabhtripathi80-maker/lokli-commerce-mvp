begin;

select plan(3);

select ok(
  position('pg_advisory_xact_lock' in pg_get_functiondef('public.convert_lokli_purchase_invoice_to_grn(uuid,uuid)'::regprocedure)) > 0,
  'GRN conversion serializes concurrent reuse of an idempotency key'
);

select ok(
  position('v_existing_intake_id is distinct from p_intake_id' in pg_get_functiondef('public.convert_lokli_purchase_invoice_to_grn(uuid,uuid)'::regprocedure)) > 0,
  'an existing idempotency key is bound to the same invoice intake'
);

select ok(
  position('Idempotency key has already been used for another invoice intake' in pg_get_functiondef('public.convert_lokli_purchase_invoice_to_grn(uuid,uuid)'::regprocedure)) > 0,
  'cross-intake key reuse is rejected instead of returning another intake GRN'
);

select * from finish();
rollback;
