alter table public.pos_payment_refunds drop constraint if exists pos_payment_refunds_refund_method_check;
alter table public.pos_payment_refunds add constraint pos_payment_refunds_refund_method_check
  check (refund_method in ('cash','upi','card','bank_transfer','cheque','wallet','other'));

do $expand$
declare
  v_def text;
  v_sig text := 'public.record_lokli_pos_payment_refund(uuid,bigint,text,text,text,uuid)';
  v_old text := 'v_method not in (''cash'',''upi'',''card'',''bank_transfer'',''cheque'',''other'')';
  v_new text := 'v_method not in (''cash'',''upi'',''card'',''bank_transfer'',''cheque'',''wallet'',''other'')';
begin
  select pg_catalog.pg_get_functiondef(v_sig::regprocedure) into v_def;
  if pg_catalog.strpos(v_def,v_old)=0 then raise exception 'Refund method validation anchor missing'; end if;
  v_def:=pg_catalog.replace(v_def,v_old,v_new);
  execute v_def;
end;
$expand$;