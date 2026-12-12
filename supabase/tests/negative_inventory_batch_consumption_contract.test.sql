begin;

select plan(8);

do $$
declare
  v_definition text := pg_get_functiondef('private.consume_lokli_inventory_batches()'::regprocedure);
begin
  perform ok(
    position('SECURITY DEFINER' in upper(v_definition)) > 0,
    'batch consumer remains SECURITY DEFINER'
  );
  perform ok(
    position('search_path TO ''''' in v_definition) > 0,
    'batch consumer pins an empty search_path'
  );
  perform ok(
    position('insert into public.inventory_batch_consumptions' in lower(v_definition)) > 0,
    'every consumed batch is written to the consumption ledger'
  );
  perform ok(
    position('when v_batch.unit_cost_paise is null then null' in lower(v_definition)) > 0,
    'unknown unit cost remains NULL in the total-cost calculation'
  );
  perform ok(
    position('if v_remaining > 0 then' in lower(v_definition)) > 0
      and position('using errcode = ''23514''' in lower(v_definition)) > 0,
    'insufficient eligible batch coverage raises a check-violation error'
  );
  perform ok(
    position('set batch_untracked_quantity = 0' in lower(v_definition)) > 0,
    'successful tracked movements persist zero untracked remainder'
  );
  perform ok(
    position('new.reference_type = ''batch_expiry_writeoff''' in lower(v_definition)) > 0,
    'special expiry-writeoff branch is retained pending caller audit'
  );
  perform ok(
    position('order by b.expires_on asc nulls last, b.created_at asc, b.id' in lower(v_definition)) > 0,
    'FIFO expiry/creation ordering remains deterministic'
  );
end;
$$;

select * from finish();
rollback;
