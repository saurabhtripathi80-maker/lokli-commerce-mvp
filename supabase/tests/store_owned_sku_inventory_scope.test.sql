begin;
select plan(6);

select ok(position('p.owner_store_id is null or p.owner_store_id = p_store_id' in pg_get_functiondef('public.record_lokli_inventory_movement(uuid,uuid,text,numeric,text,uuid,text)'::regprocedure)) > 0,'global catalogue SKUs and the target store own SKUs remain eligible');
select ok(position('Active SKU is not available to this retailer store' in pg_get_functiondef('public.record_lokli_inventory_movement(uuid,uuid,text,numeric,text,uuid,text)'::regprocedure)) > 0,'a SKU owned by another store is rejected');
select ok(position('private.has_store_role(p_store_id' in pg_get_functiondef('public.record_lokli_inventory_movement(uuid,uuid,text,numeric,text,uuid,text)'::regprocedure)) > 0,'existing store role checks remain');
select ok((select prosecdef from pg_proc where oid='public.record_lokli_inventory_movement(uuid,uuid,text,numeric,text,uuid,text)'::regprocedure),'RPC remains SECURITY DEFINER');
select ok((select coalesce(array_to_string(proconfig,','),'') like '%search_path=""%' from pg_proc where oid='public.record_lokli_inventory_movement(uuid,uuid,text,numeric,text,uuid,text)'::regprocedure),'RPC retains empty search_path');
select ok(has_function_privilege('authenticated','public.record_lokli_inventory_movement(uuid,uuid,text,numeric,text,uuid,text)','EXECUTE') and not has_function_privilege('anon','public.record_lokli_inventory_movement(uuid,uuid,text,numeric,text,uuid,text)','EXECUTE'),'RPC remains authenticated-only');

select * from finish();
rollback;
