do $migration$
declare
  v_guard text := pg_catalog.pg_get_functiondef('private.guard_lokli_expired_batch_stock()'::regprocedure);
begin
  if position('new.reserved_delta>v_valid_available' in v_guard) = 0 then
    v_guard := replace(v_guard,
      ' if new.movement_type=''reservation'' and new.reserved_delta>greatest(0,v_on_hand_before-v_reserved_before-v_expired_batches) then',
      ' if new.movement_type=''reservation'' and new.reserved_delta>v_valid_available then');
    v_guard := replace(v_guard,
      'Reservation blocked: expired batches are not available for customer orders.',
      'Reservation blocked: expired or recalled batches are not available for customer orders.');
    if position('new.reserved_delta>v_valid_available' in v_guard) = 0
       or position('expired or recalled batches' in v_guard) = 0 then
      raise exception 'Could not safely patch reservation guard to include recalled stock';
    end if;
    execute v_guard;
  end if;
end;
$migration$;
