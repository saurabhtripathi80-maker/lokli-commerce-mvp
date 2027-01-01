begin;
select plan(6);

select ok(
 position('v_expected_tax bigint' in lower(pg_get_functiondef('private.submit_lokli_supplier_tax_invoice(uuid,text,text,text,bigint,jsonb)'::regprocedure)))>0,
 'Supplier tax invoice computes expected GST'
);

select ok(
 position('v_expected_tax:=round(v_taxable*v_gst/100)::bigint' in regexp_replace(lower(pg_get_functiondef('private.submit_lokli_supplier_tax_invoice(uuid,text,text,text,bigint,jsonb)'::regprocedure)),'[[:space:]]+','','g'))>0,
 'GST amount is calculated from taxable value and GST rate'
);

select ok(
 position('abs(v_igst-v_expected_tax)>1' in regexp_replace(lower(pg_get_functiondef('private.submit_lokli_supplier_tax_invoice(uuid,text,text,text,bigint,jsonb)'::regprocedure)),'[[:space:]]+','','g'))>0,
 'IGST must match the calculated tax within one paisa'
);

select ok(
 position('abs((v_cgst+v_sgst)-v_expected_tax)>1' in regexp_replace(lower(pg_get_functiondef('private.submit_lokli_supplier_tax_invoice(uuid,text,text,text,bigint,jsonb)'::regprocedure)),'[[:space:]]+','','g'))>0,
 'CGST plus SGST must match the calculated tax'
);

select ok(
 (select prosecdef and proconfig @> array['search_path=""']::text[] from pg_proc where oid='private.submit_lokli_supplier_tax_invoice(uuid,text,text,text,bigint,jsonb)'::regprocedure),
 'Private invoice function remains a hardened definer function'
);

select ok(
 not has_function_privilege('anon','public.submit_lokli_supplier_tax_invoice(uuid,text,text,text,bigint,jsonb)','EXECUTE')
 and has_function_privilege('authenticated','public.submit_lokli_supplier_tax_invoice(uuid,text,text,text,bigint,jsonb)','EXECUTE'),
 'Supplier tax invoice wrapper remains authenticated-only'
);

select * from finish();
rollback;
