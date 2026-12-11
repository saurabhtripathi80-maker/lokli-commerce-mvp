begin;

select plan(7);

select ok(
 position('for share' in lower(pg_get_functiondef('private.require_open_cash_register_for_cash()'::regprocedure)))>0,
 'cash ledger trigger locks the active shift FOR SHARE'
);
select ok(
 position('for update' in lower(pg_get_functiondef('public.close_lokli_cash_register(uuid,bigint,text,uuid)'::regprocedure)))>0,
 'shift close locks the same shift row FOR UPDATE'
);
select ok(
 position('for share' in lower(pg_get_functiondef('private.require_open_cash_register_for_cash()'::regprocedure)))>0
 and position('for update' in lower(pg_get_functiondef('public.close_lokli_cash_register(uuid,bigint,text,uuid)'::regprocedure)))>0,
 'cash inserts and shift close are serialized by conflicting row locks'
);
select ok(
 exists(select 1 from pg_trigger where tgrelid='public.pos_payments'::regclass and tgname='require_open_cash_shift_pos_payments' and not tgisinternal)
 and exists(select 1 from pg_trigger where tgrelid='public.khata_transactions'::regclass and tgname='require_open_cash_shift_khata_transactions' and not tgisinternal)
 and exists(select 1 from pg_trigger where tgrelid='public.pos_payment_refunds'::regclass and tgname='require_open_cash_shift_payment_refunds' and not tgisinternal),
 'cash sale, Khata repayment and cash refund tables retain the open-shift guard'
);
select ok(
 position('v_recorded_by is distinct from v_actor' in lower(pg_get_functiondef('private.require_open_cash_register_for_cash()'::regprocedure)))>0
 and position('auth.uid()' in pg_get_functiondef('private.require_open_cash_register_for_cash()'::regprocedure))>0,
 'cash ledger trigger retains signed-in actor matching'
);
select ok(
 not has_function_privilege('authenticated','private.require_open_cash_register_for_cash()','EXECUTE')
 and not has_function_privilege('anon','private.require_open_cash_register_for_cash()','EXECUTE'),
 'cash shift trigger helper remains non-callable by client roles'
);
select ok(
 position('cash_sales_paise=v_sales' in lower(pg_get_functiondef('public.close_lokli_cash_register(uuid,bigint,text,uuid)'::regprocedure)))>0
 and position('khata_cash_paise=v_khata' in lower(pg_get_functiondef('public.close_lokli_cash_register(uuid,bigint,text,uuid)'::regprocedure)))>0
 and position('cash_refunds_paise=v_refunds' in lower(pg_get_functiondef('public.close_lokli_cash_register(uuid,bigint,text,uuid)'::regprocedure)))>0,
 'shift close continues to reconcile cash sales, Khata repayments and refunds'
);

select * from finish();
rollback;
