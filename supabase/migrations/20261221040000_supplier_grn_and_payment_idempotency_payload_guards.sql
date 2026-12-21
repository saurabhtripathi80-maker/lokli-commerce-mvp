alter table public.purchase_goods_receipts
  add column if not exists request_fingerprint text;

do $migration$
declare
  v_grn_definition text;
  v_payment_definition text;
  v_old text;
  v_new text;
begin
  v_grn_definition := pg_get_functiondef(
    'private.receive_lokli_purchase_order(uuid,uuid,uuid,jsonb,text)'::regprocedure
  );

  if position('v_request_fingerprint text;' in v_grn_definition) = 0 then
    v_grn_definition := replace(
      v_grn_definition,
      'v_line_dispatch_id uuid;',
      'v_line_dispatch_id uuid; v_request_fingerprint text;'
    );
  end if;

  v_old := '  select id into v_receipt_id from public.purchase_goods_receipts';
  v_new := '  v_request_fingerprint := md5(jsonb_build_object(''store_id'',p_store_id,''dispatch_id'',v_receipt_dispatch_id,''note'',left(coalesce(p_note,''''),500),''items'',p_items)::text);' || chr(10) || v_old;
  if position(v_old in v_grn_definition) > 0 then
    v_grn_definition := replace(v_grn_definition, v_old, v_new);
  end if;

  v_grn_definition := replace(
    v_grn_definition,
    'gr.store_id=p_store_id and gr.dispatch_id=v_receipt_dispatch_id',
    'gr.store_id=p_store_id and gr.dispatch_id=v_receipt_dispatch_id and gr.received_by=(select auth.uid()) and gr.note=left(coalesce(p_note, ''''),500) and gr.request_fingerprint=v_request_fingerprint'
  );

  v_old := 'insert into public.purchase_goods_receipts(grn_number,purchase_order_id,dispatch_id,store_id,idempotency_key,note,received_by)';
  v_new := 'insert into public.purchase_goods_receipts(grn_number,purchase_order_id,dispatch_id,store_id,idempotency_key,note,received_by,request_fingerprint)';
  v_grn_definition := replace(v_grn_definition, v_old, v_new);

  v_old := 'left(coalesce(p_note,''''),500),(select auth.uid())) returning id into v_receipt_id;';
  v_new := 'left(coalesce(p_note,''''),500),(select auth.uid()),v_request_fingerprint) returning id into v_receipt_id;';
  v_grn_definition := replace(v_grn_definition, v_old, v_new);

  if position('v_request_fingerprint := md5(' in v_grn_definition) = 0
     or position('gr.request_fingerprint=v_request_fingerprint' in v_grn_definition) = 0
     or position('request_fingerprint)' in v_grn_definition) = 0 then
    raise exception 'Could not safely harden GRN idempotency; expected function fragments were not found';
  end if;
  execute v_grn_definition;

  v_payment_definition := pg_get_functiondef(
    'private.record_lokli_supplier_invoice_payment(uuid,bigint,text,date,text,text,uuid)'::regprocedure
  );

  v_payment_definition := replace(
    v_payment_definition,
    'v_existing uuid;' || chr(10) || ' v_existing_invoice uuid;',
    'v_existing public.purchase_supplier_invoice_payments%rowtype;'
  );

  v_old := ' select id,invoice_id into v_existing,v_existing_invoice' || chr(10) ||
           ' from public.purchase_supplier_invoice_payments where idempotency_key=p_idempotency_key;' || chr(10) ||
           ' if v_existing is not null then' || chr(10) ||
           '  if v_existing_invoice is distinct from v_invoice.id then raise exception ''Idempotency key has already been used for another invoice''; end if;' || chr(10) ||
           '  return jsonb_build_object(''payment_id'',v_existing,''duplicate_request'',true);' || chr(10) ||
           ' end if;';
  v_new := ' select * into v_existing from public.purchase_supplier_invoice_payments where idempotency_key=p_idempotency_key;' || chr(10) ||
           ' if v_existing.id is not null then' || chr(10) ||
           '  if v_existing.invoice_id is distinct from v_invoice.id' || chr(10) ||
           '     or v_existing.amount_paise is distinct from p_amount_paise' || chr(10) ||
           '     or v_existing.payment_method is distinct from p_payment_method' || chr(10) ||
           '     or v_existing.payment_date is distinct from p_payment_date' || chr(10) ||
           '     or v_existing.reference_number is distinct from nullif(btrim(p_reference_number),'''')' || chr(10) ||
           '     or v_existing.note is distinct from left(coalesce(p_note,''''),500)' || chr(10) ||
           '     or v_existing.recorded_by is distinct from (select auth.uid()) then' || chr(10) ||
           '    raise exception ''Idempotency key was already used with a different supplier payment payload'';' || chr(10) ||
           '  end if;' || chr(10) ||
           '  return jsonb_build_object(''payment_id'',v_existing.id,''duplicate_request'',true);' || chr(10) ||
           ' end if;';
  if position(v_old in v_payment_definition) = 0 then
    raise exception 'Could not safely harden supplier payment idempotency; expected replay block was not found';
  end if;
  v_payment_definition := replace(v_payment_definition, v_old, v_new);

  if position('v_existing.amount_paise is distinct from p_amount_paise' in v_payment_definition) = 0
     or position('v_existing.recorded_by is distinct from (select auth.uid())' in v_payment_definition) = 0 then
    raise exception 'Supplier payment replay payload guards were not installed';
  end if;
  execute v_payment_definition;
end;
$migration$;
