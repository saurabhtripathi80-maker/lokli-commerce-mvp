begin;

select plan(4);

select ok(
  exists (
    select 1
    from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'inventory_movements'
      and t.tgname = 'inventory_movements_guard_uninspected_return'
      and not t.tgisinternal
      and t.tgenabled <> 'D'
  ),
  'inventory movement ledger has an enabled return guard'
);

select ok(
  position('new.movement_type=''return''' in
    regexp_replace(lower(pg_get_functiondef('private.guard_lokli_uninspected_inventory_return()'::regprocedure)), '\s+', '', 'g')
  ) > 0,
  'the guard rejects return movement types at the ledger boundary'
);

select throws_ok(
  $$insert into public.inventory_movements (movement_type) values ('return')$$,
  '23514',
  'Customer return stock must be inspected as sealed and saleable before restocking',
  'generic return inserts are rejected before they can change stock'
);

select ok(
  (select coalesce(proconfig, '{}'::text[]) @> array['search_path=""']::text[]
   from pg_proc
   where oid = 'private.guard_lokli_uninspected_inventory_return()'::regprocedure),
  'trigger function pins an empty search_path'
);

select * from finish();
rollback;
