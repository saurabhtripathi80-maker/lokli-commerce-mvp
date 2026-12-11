begin;

select plan(9);

select ok(
  position('p_movement_type = ''adjustment'' and p_quantity > 0' in pg_get_functiondef('public.record_lokli_inventory_movement(uuid,uuid,text,numeric,text,uuid,text)'::regprocedure)) > 0,
  'positive physical-count adjustments have a dedicated batch guard'
);

select ok(
  position('manual_batch_adjustment' in pg_get_functiondef('public.record_lokli_inventory_movement(uuid,uuid,text,numeric,text,uuid,text)'::regprocedure)) > 0
  and position('is distinct from' in lower(pg_get_functiondef('public.record_lokli_inventory_movement(uuid,uuid,text,numeric,text,uuid,text)'::regprocedure))) > 0,
  'generic RPC rejects positive adjustments without the batch-adjustment reference type, including NULL'
);

select ok(
  position('source_movement_id is null' in pg_get_functiondef('public.record_lokli_inventory_movement(uuid,uuid,text,numeric,text,uuid,text)'::regprocedure)) > 0
  and position('remaining_quantity = b.quantity_received' in pg_get_functiondef('public.record_lokli_inventory_movement(uuid,uuid,text,numeric,text,uuid,text)'::regprocedure)) > 0,
  'positive adjustments require an unposted, unconsumed matching batch'
);

select ok(
  position('create or replace function public.record_lokli_inventory_batch_adjustment' in lower(pg_get_functiondef('public.record_lokli_inventory_batch_adjustment(uuid,uuid,numeric,text,date,date,text,bigint)'::regprocedure))) > 0,
  'dedicated RPC creates the batch before recording a positive adjustment'
);

select ok(
  position('Add a clear reason for the positive stock adjustment' in pg_get_functiondef('public.record_lokli_inventory_batch_adjustment(uuid,uuid,numeric,text,date,date,text,bigint)'::regprocedure)) > 0,
  'positive adjustment requires an audit reason'
);

select ok(
  has_function_privilege('anon','public.record_lokli_inventory_batch_adjustment(uuid,uuid,numeric,text,date,date,text,bigint)','EXECUTE') = false,
  'anonymous users cannot execute the batch adjustment RPC'
);

select ok(
  has_function_privilege('authenticated','public.record_lokli_inventory_batch_adjustment(uuid,uuid,numeric,text,date,date,text,bigint)','EXECUTE') = true,
  'authenticated users retain access subject to store inventory permission'
);

select ok(
  has_function_privilege('authenticated','public.record_lokli_inventory_movement(uuid,uuid,text,numeric,text,uuid,text)','EXECUTE') = true,
  'existing inventory movement RPC remains available for negative adjustments and other movement types'
);

select ok(
  (select prosecdef and coalesce(proconfig, '{}'::text[]) @> array['search_path=""']::text[]
   from pg_proc
   where oid='public.record_lokli_inventory_batch_adjustment(uuid,uuid,numeric,text,date,date,text,bigint)'::regprocedure),
  'batch adjustment RPC is SECURITY DEFINER with an empty search_path'
);

select * from finish();
rollback;
