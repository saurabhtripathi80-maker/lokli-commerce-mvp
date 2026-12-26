alter table public.purchase_invoice_grns
  add column if not exists request_fingerprint text;

do $migration$
declare
  v_definition text;
  v_old text;
  v_new text;
begin
  v_definition := pg_get_functiondef(
    'public.convert_lokli_purchase_invoice_to_grn(uuid,uuid)'::regprocedure
  );

  v_definition := replace(
    v_definition,
    'v_grn_number text;',
    'v_grn_number text;' || chr(10) || ' v_request_fingerprint text;' || chr(10) || ' v_existing public.purchase_invoice_grns%rowtype;'
  );

  v_old := ' if exists(select 1 from public.purchase_invoice_grns where idempotency_key=p_idempotency_key) then' || chr(10) ||
           '   select id,grn_number into v_grn_id,v_grn_number from public.purchase_invoice_grns where idempotency_key=p_idempotency_key;' || chr(10) ||
           '   return jsonb_build_object(''status'',''converted_to_grn'',''grn_id'',v_grn_id,''grn_number'',v_grn_number,''already_converted'',true);' || chr(10) ||
           ' end if;';
  v_new := ' v_request_fingerprint := md5(jsonb_build_object(''intake_id'',p_intake_id,''store_id'',v_intake.store_id,''reviewed_data'',v_intake.reviewed_data)::text);' || chr(10) ||
           ' select * into v_existing from public.purchase_invoice_grns where idempotency_key=p_idempotency_key;' || chr(10) ||
           ' if v_existing.id is not null then' || chr(10) ||
           '   if v_existing.intake_id is distinct from p_intake_id' || chr(10) ||
           '      or v_existing.store_id is distinct from v_intake.store_id' || chr(10) ||
           '      or v_existing.received_by is distinct from v_user' || chr(10) ||
           '      or v_existing.request_fingerprint is distinct from v_request_fingerprint then' || chr(10) ||
           '     raise exception ''Idempotency key has already been used for a different purchase invoice conversion request'';' || chr(10) ||
           '   end if;' || chr(10) ||
           '   return jsonb_build_object(''status'',''converted_to_grn'',''grn_id'',v_existing.id,''grn_number'',v_existing.grn_number,''already_converted'',true);' || chr(10) ||
           ' end if;';
  if position(v_old in v_definition)=0 then
    raise exception 'Could not safely harden OCR invoice GRN idempotency replay block';
  end if;
  v_definition := replace(v_definition,v_old,v_new);

  v_old := 'round_off_paise,received_by,idempotency_key)';
  v_new := 'round_off_paise,received_by,idempotency_key,request_fingerprint)';
  v_definition := replace(v_definition,v_old,v_new);

  v_old := 'v_other,v_discount,v_round_off,v_user,p_idempotency_key);';
  v_new := 'v_other,v_discount,v_round_off,v_user,p_idempotency_key,v_request_fingerprint);';
  v_definition := replace(v_definition,v_old,v_new);

  if position('v_existing.intake_id is distinct from p_intake_id' in v_definition)=0
     or position('v_existing.request_fingerprint is distinct from v_request_fingerprint' in v_definition)=0
     or position('request_fingerprint)' in v_definition)=0 then
    raise exception 'OCR invoice GRN idempotency payload guards were not installed';
  end if;
  execute v_definition;
end;
$migration$;
