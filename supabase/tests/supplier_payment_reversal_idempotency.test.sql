begin;

select plan(8);

-- Normalize whitespace so the assertions validate the stored function contract.
select ok(
 position('v_existing.payment_idisdistinctfromp_payment_id' in regexp_replace(lower(pg_get_functiondef('private.record_lokli_supplier_invoice_payment_reversal(uuid,bigint,text,text,uuid)'::regprocedure)),'[[:space:]]+','','g'))>0,
 'reversal replay binds the original payment'
);
select ok(
 position('v_existing.invoice_idisdistinctfromv_invoice.id' in regexp_replace(lower(pg_get_functiondef('private.record_lokli_supplier_invoice_payment_reversal(uuid,bigint,text,text,uuid)'::regprocedure)),'[[:space:]]+','','g'))>0,
 'reversal replay binds the original invoice'
);
select ok(
 position('v_existing.amount_paiseisdistinctfromp_amount_paise' in regexp_replace(lower(pg_get_functiondef('private.record_lokli_supplier_invoice_payment_reversal(uuid,bigint,text,text,uuid)'::regprocedure)),'[[:space:]]+','','g'))>0,
 'reversal replay rejects a changed amount'
);
select ok(
 position('v_existing.reasonisdistinctfromleft(btrim(p_reason),500)' in regexp_replace(lower(pg_get_functiondef('private.record_lokli_supplier_invoice_payment_reversal(uuid,bigint,text,text,uuid)'::regprocedure)),'[[:space:]]+','','g'))>0,
 'reversal replay rejects a changed reason'
);
select ok(
 position('v_existing.reversal_reference_numberisdistinctfrom' in regexp_replace(lower(pg_get_functiondef('private.record_lokli_supplier_invoice_payment_reversal(uuid,bigint,text,text,uuid)'::regprocedure)),'[[:space:]]+','','g'))>0,
 'reversal replay rejects a changed reference'
);
select ok(
 position('v_existing.reversed_byisdistinctfrom(selectauth.uid())' in regexp_replace(lower(pg_get_functiondef('private.record_lokli_supplier_invoice_payment_reversal(uuid,bigint,text,text,uuid)'::regprocedure)),'[[:space:]]+','','g'))>0,
 'reversal replay binds the original actor'
);
select ok(
 position('reversal exceeds the unreversed amount' in lower(pg_get_functiondef('private.record_lokli_supplier_invoice_payment_reversal(uuid,bigint,text,text,uuid)'::regprocedure)))>0,
 'reversal continues to enforce the unreversed payment cap'
);
select ok(
 position('private.has_org_role' in lower(pg_get_functiondef('private.record_lokli_supplier_invoice_payment_reversal(uuid,bigint,text,text,uuid)'::regprocedure)))>0,
 'reversal continues to require retailer owner/admin authorization'
);

select * from finish();
rollback;
