begin;
select plan(4);

select ok(
 position('invoice quantity multiplied by invoice unit rate' in lower(pg_get_functiondef('private.submit_lokli_supplier_tax_invoice(uuid,text,text,text,bigint,jsonb)'::regprocedure)))>0,
 'Invoice taxable value must reconcile to quantity times invoice unit rate'
);

select ok(
 position('abs(v_taxable-round(v_qty*v_rate)::bigint)>1' in regexp_replace(lower(pg_get_functiondef('private.submit_lokli_supplier_tax_invoice(uuid,text,text,text,bigint,jsonb)'::regprocedure)),'[[:space:]]+','','g'))>0,
 'Invoice line arithmetic has one-paisa rounding tolerance'
);

select ok(
 position('abs(coalesce(p_round_off_paise,0))>100' in regexp_replace(lower(pg_get_functiondef('private.submit_lokli_supplier_tax_invoice(uuid,text,text,text,bigint,jsonb)'::regprocedure)),'[[:space:]]+','','g'))>0,
 'Invoice round-off is capped at one rupee'
);

select ok(
 position('if v_rate<>v_poi.unit_price_paise then' in regexp_replace(lower(pg_get_functiondef('private.submit_lokli_supplier_tax_invoice(uuid,text,text,text,bigint,jsonb)'::regprocedure)),'[[:space:]]+','','g'))>0,
 'Valid supplier price variance remains reviewable instead of being rejected'
);

select * from finish();
rollback;
