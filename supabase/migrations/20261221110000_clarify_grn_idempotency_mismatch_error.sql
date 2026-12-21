do $migration$
declare
  v_definition text;
  v_old constant text := 'Idempotency key has already been used for a different store or dispatch';
  v_new constant text := 'Idempotency key has already been used for a different goods-receipt request';
begin
  v_definition := pg_get_functiondef('private.receive_lokli_purchase_order(uuid,uuid,uuid,jsonb,text)'::regprocedure);
  if position(v_old in v_definition) = 0 then
    raise exception 'Expected GRN idempotency mismatch message was not found; migration stopped';
  end if;
  execute replace(v_definition, v_old, v_new);
end;
$migration$;