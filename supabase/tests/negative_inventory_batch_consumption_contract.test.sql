begin;

select plan(8);

select ok(
  position('SECURITY DEFINER' in upper(pg_get_functiondef('private.consume_lokli_inventory_batches()'::regprocedure))) > 0,
  'batch consumer remains SECURITY DEFINER'
);
select ok(
  position('search_path TO ''''' in pg_get_functiondef('private.consume_lokli_inventory_batches()'::regprocedure)) > 0,
  'batch consumer pins an empty search_path'
);
select ok(
  position('insert into public.inventory_batch_consumptions' in lower(pg_get_functiondef('private.consume_lokli_inventory_batches()'::regprocedure))) > 0,
  'every consumed batch is written to the consumption ledger'
);
select ok(
  position('when v_batch.unit_cost_paise is null then null' in lower(pg_get_functiondef('private.consume_lokli_inventory_batches()'::regprocedure))) > 0,
  'unknown unit cost remains NULL in the total-cost calculation'
);
select ok(
  position('if v_remaining > 0 then' in lower(pg_get_functiondef('private.consume_lokli_inventory_batches()'::regprocedure))) > 0
    and position('using errcode = ''23514''' in lower(pg_get_functiondef('private.consume_lokli_inventory_batches()'::regprocedure))) > 0,
  'insufficient eligible batch coverage raises a check-violation error'
);
select ok(
  position('set batch_untracked_quantity = 0' in lower(pg_get_functiondef('private.consume_lokli_inventory_batches()'::regprocedure))) > 0,
  'successful tracked movements persist zero untracked remainder'
);
select ok(
  position('new.reference_type = ''batch_expiry_writeoff''' in lower(pg_get_functiondef('private.consume_lokli_inventory_batches()'::regprocedure))) > 0,
  'special expiry-writeoff branch is retained pending caller audit'
);
select ok(
  position('order by b.expires_on asc nulls last, b.created_at asc, b.id' in lower(pg_get_functiondef('private.consume_lokli_inventory_batches()'::regprocedure))) > 0,
  'FIFO expiry/creation ordering remains deterministic'
);

select * from finish();
rollback;
