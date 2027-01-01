begin;
select plan(13);

select has_table('public','store_order_delivery_locations','delivery partner GPS location table exists');
select ok((select relrowsecurity from pg_class where oid='public.store_order_delivery_locations'::regclass),'delivery partner GPS locations have RLS enabled');
select ok(not has_table_privilege('anon','public.store_order_delivery_locations','SELECT'),'anonymous users cannot read partner GPS locations');
select ok(not has_table_privilege('authenticated','public.store_order_delivery_locations','SELECT'),'customers and store users cannot directly read partner GPS rows');
select ok(not has_table_privilege('authenticated','public.store_order_delivery_locations','INSERT'),'clients cannot forge partner GPS updates');
select ok(to_regprocedure('public.update_lokli_delivery_location(uuid,numeric,numeric,numeric)') is not null,'assigned partner location RPC exists');
select ok(to_regprocedure('public.get_lokli_customer_delivery_tracking(uuid)') is not null,'customer tracking RPC exists');
select ok(has_function_privilege('authenticated','public.update_lokli_delivery_location(uuid,numeric,numeric,numeric)','EXECUTE'),'authenticated delivery partners can submit location through scoped RPC');
select ok(not has_function_privilege('anon','public.update_lokli_delivery_location(uuid,numeric,numeric,numeric)','EXECUTE'),'anonymous users cannot submit delivery locations');
select ok(has_function_privilege('authenticated','public.get_lokli_customer_delivery_tracking(uuid)','EXECUTE'),'authenticated customers can read tracking through ownership-checked RPC');
select ok(not has_function_privilege('anon','public.get_lokli_customer_delivery_tracking(uuid)','EXECUTE'),'anonymous users cannot read customer tracking');
select ok((select prosecdef and proconfig @> array['search_path=""'] and position('delivery_assignee_user_id' in pg_get_functiondef(oid))>0 from pg_proc where oid='public.update_lokli_delivery_location(uuid,numeric,numeric,numeric)'::regprocedure),'location RPC is definer-protected and enforces assigned-partner ownership');
select ok((select prosecdef and proconfig @> array['search_path=""'] and position('customer_id=v_user' in pg_get_functiondef(oid))>0 from pg_proc where oid='public.get_lokli_customer_delivery_tracking(uuid)'::regprocedure),'tracking RPC is definer-protected and restricted to the owning customer');

select * from finish();
rollback;
