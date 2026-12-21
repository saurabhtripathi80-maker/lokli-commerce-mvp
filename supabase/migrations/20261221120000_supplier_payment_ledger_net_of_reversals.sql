do $migration$
declare
  v_oid regprocedure := 'private.record_lokli_supplier_invoice_payment(uuid,bigint,text,date,text,text,uuid)'::regprocedure;
  v_definition text;
  v_old text := 'select coalesce(sum(amount_paise),0) into v_ledger_paid from public.purchase_supplier_invoice_payments where invoice_id=v_invoice.id;';
  v_new text := 'select coalesce((select sum(p.amount_paise) from public.purchase_supplier_invoice_payments p where p.invoice_id=v_invoice.id),0) - coalesce((select sum(r.amount_paise) from public.purchase_supplier_invoice_payment_reversals r where r.invoice_id=v_invoice.id),0) into v_ledger_paid;';
begin
  select pg_get_functiondef(v_oid::oid) into v_definition;

  if position(v_new in v_definition)>0 then
    return;
  end if;
  if position(v_old in v_definition)=0 then
    raise exception 'Expected gross payment-ledger reconciliation not found; refusing unsafe payment RPC rewrite';
  end if;

  v_definition:=replace(v_definition,v_old,v_new);
  if position(v_new in v_definition)=0 then
    raise exception 'Net payment-ledger reconciliation insertion failed';
  end if;

  execute v_definition;
end;
$migration$;


do $migration$
declare
  v_oid regprocedure := 'public.send_lokli_supplier_invoice_reminder(uuid,text)'::regprocedure;
  v_definition text;
  v_old text := 'select coalesce(sum(amount_paise),0) into v_ledger_paid from public.purchase_supplier_invoice_payments where invoice_id=v_invoice.id;';
  v_new text := 'select coalesce((select sum(p.amount_paise) from public.purchase_supplier_invoice_payments p where p.invoice_id=v_invoice.id),0) - coalesce((select sum(r.amount_paise) from public.purchase_supplier_invoice_payment_reversals r where r.invoice_id=v_invoice.id),0) into v_ledger_paid;';
begin
  select pg_get_functiondef(v_oid::oid) into v_definition;
  if position(v_new in v_definition)>0 then return; end if;
  if position(v_old in v_definition)=0 then
    raise exception 'Expected gross payment-ledger reconciliation in reminder RPC not found; refusing unsafe rewrite';
  end if;
  v_definition:=replace(v_definition,v_old,v_new);
  if position(v_new in v_definition)=0 then raise exception 'Net reminder ledger reconciliation insertion failed'; end if;
  execute v_definition;
end;
$migration$;
