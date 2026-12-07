alter table public.pos_payments drop constraint if exists pos_payments_payment_method_check;
alter table public.pos_payments add constraint pos_payments_payment_method_check
  check (payment_method in ('cash','upi','card','bank_transfer','cheque','wallet','other'));

do $expand$
declare
  v_sig text;
  v_def text;
  v_old text := 'v_method not in (''cash'',''upi'',''card'',''other'')';
  v_new text := 'v_method not in (''cash'',''upi'',''card'',''bank_transfer'',''cheque'',''wallet'',''other'')';
begin
  foreach v_sig in array array[
    'public.create_lokli_pos_sale(uuid,uuid,jsonb,jsonb,text,uuid,date)',
    'public.create_lokli_order_pos_sale(uuid,uuid,jsonb,text)',
    'public.record_lokli_order_payment_collection(uuid,bigint,text,text,uuid)'
  ] loop
    select pg_catalog.pg_get_functiondef(v_sig::regprocedure) into v_def;
    if pg_catalog.strpos(v_def,v_old)=0 then
      raise exception 'Payment method validation anchor missing in %',v_sig;
    end if;
    v_def:=pg_catalog.replace(v_def,v_old,v_new);
    execute v_def;
  end loop;
end;
$expand$;