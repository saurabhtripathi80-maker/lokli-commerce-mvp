begin;
select plan(4);
select ok(position('Idempotency key has already been used for a different goods-receipt request' in pg_get_functiondef('private.receive_lokli_purchase_order(uuid,uuid,uuid,jsonb,text)'::regprocedure)) > 0, 'GRN idempotency mismatch explains that the full goods-receipt request must match');
select ok(position('different store or dispatch' in pg_get_functiondef('private.receive_lokli_purchase_order(uuid,uuid,uuid,jsonb,text)'::regprocedure)) = 0, 'misleading narrow GRN replay error is removed');
select ok((select prosecdef from pg_proc where oid='private.receive_lokli_purchase_order(uuid,uuid,uuid,jsonb,text)'::regprocedure), 'GRN receiver remains SECURITY DEFINER');
select ok((select proconfig @> array['search_path=""'] from pg_proc where oid='private.receive_lokli_purchase_order(uuid,uuid,uuid,jsonb,text)'::regprocedure), 'GRN receiver retains an empty search_path');
select * from finish();
rollback;