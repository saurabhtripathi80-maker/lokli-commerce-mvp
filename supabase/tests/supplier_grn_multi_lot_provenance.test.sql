begin;

select plan(8);

select ok(
  exists (
    select 1
    from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    where not t.tgisinternal
      and c.oid = 'public.inventory_movements'::regclass
      and t.tgname = 'inventory_movements_link_grn_batches'
      and t.tgfoid = 'private.link_lokli_grn_batches_to_source_movement()'::regprocedure
  ),
  'supplier GRN provenance trigger remains installed'
);

select ok(
  position('return new' in lower(pg_get_functiondef('private.link_lokli_grn_batches_to_source_movement()'::regprocedure))) > 0,
  'supplier GRN trigger preserves the inserted movement without rewriting batch provenance'
);

select ok(
  position('set source_movement_id = new.id' in lower(pg_get_functiondef('private.link_lokli_grn_batches_to_source_movement()'::regprocedure))) = 0,
  'aggregate GRN movement id is not assigned to every receipt lot'
);

select ok(
  exists (
    select 1 from pg_indexes
    where schemaname = 'public'
      and tablename = 'inventory_movements'
      and indexname = 'inventory_movements_supplier_grn_once_per_sku_uidx'
  ),
  'one aggregate supplier GRN movement per receipt and SKU prevents replay'
);

select ok(
  exists (
    select 1 from pg_indexes
    where schemaname = 'public'
      and tablename = 'inventory_batches'
      and indexname = 'inventory_batches_source_movement_uidx'
  ),
  'unique movement-link constraint remains intact for single-batch inward paths'
);

select ok(
  (select prosecdef
      and coalesce(proconfig, '{}'::text[]) @> array['search_path=""']::text[]
   from pg_proc
   where oid = 'private.link_lokli_grn_batches_to_source_movement()'::regprocedure),
  'trigger function retains SECURITY DEFINER and an empty search_path'
);


select ok(
  position('from public.store_inventory i' in lower(pg_get_functiondef('public.record_lokli_inventory_movement(uuid,uuid,text,numeric,text,uuid,text)'::regprocedure)))
    < position('from public.inventory_batches b' in lower(pg_get_functiondef('public.record_lokli_inventory_movement(uuid,uuid,text,numeric,text,uuid,text)'::regprocedure))),
  'inventory aggregate row is locked before any batch row to keep stock mutation lock order consistent'
);

select ok(
  position('order by (' in lower(pg_get_functiondef('private.receive_lokli_purchase_order(uuid,uuid,uuid,jsonb,text)'::regprocedure))) > 0
    and position('poi.sku_id' in lower(pg_get_functiondef('private.receive_lokli_purchase_order(uuid,uuid,uuid,jsonb,text)'::regprocedure))) > 0,
  'multi-SKU GRN receipt lines are processed in deterministic SKU order to avoid opposite-order row-lock deadlocks'
);

select * from finish();
rollback;
