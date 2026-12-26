do $migration$
declare
  v_definition text;
  v_old text;
  v_new text;
begin
  v_definition := pg_get_functiondef(
    'public.convert_lokli_purchase_invoice_to_grn(uuid,uuid)'::regprocedure
  );

  v_old := ' if v_intake.status=''converted_to_grn'' then' || chr(10) ||
           '   select id,grn_number into v_grn_id,v_grn_number from public.purchase_invoice_grns where intake_id=p_intake_id;' || chr(10) ||
           '   return jsonb_build_object(''status'',''converted_to_grn'',''grn_id'',v_grn_id,''grn_number'',v_grn_number,''already_converted'',true);' || chr(10) ||
           ' end if;';
  if position(v_old in v_definition)=0 then
    raise exception 'Could not locate the early converted-intake replay branch';
  end if;
  v_definition := replace(v_definition,v_old,'');

  v_old := ' end if;' || chr(10) || ' v_data:=v_intake.reviewed_data;';
  v_new := ' end if;' || chr(10) ||
           ' if v_intake.status=''converted_to_grn'' then' || chr(10) ||
           '   raise exception ''Purchase invoice has already been converted with a different idempotency request'' using errcode=''23505'';' || chr(10) ||
           ' end if;' || chr(10) ||
           ' v_data:=v_intake.reviewed_data;';
  if position(v_old in v_definition)=0 then
    raise exception 'Could not locate the post-idempotency invoice conversion guard';
  end if;
  v_definition := replace(v_definition,v_old,v_new);

  if position('v_existing.request_fingerprint is distinct from v_request_fingerprint' in v_definition)=0
     or position('already been converted with a different idempotency request' in v_definition)=0
     or position('if v_intake.status=''converted_to_grn'' then' in v_definition)=0 then
    raise exception 'Completed invoice replay guard verification failed';
  end if;

  execute v_definition;
end;
$migration$;

comment on function public.convert_lokli_purchase_invoice_to_grn(uuid,uuid)
  is 'Converts an approved invoice once; exact retries must match the original actor, intake, store, idempotency key and reviewed payload.';
