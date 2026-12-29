begin;
select plan(9);
select ok((select count(*)=4 from pg_tables where schemaname='public' and tablename in ('supplier_price_lists','supplier_price_list_items','supplier_price_list_tiers','supplier_price_list_events')),'all supplier price list tables exist');
select ok((select count(*)=4 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname in ('supplier_price_lists','supplier_price_list_items','supplier_price_list_tiers','supplier_price_list_events') and c.relrowsecurity),'RLS is enabled on every supplier price table');
select ok((select count(*)=4 from pg_policies where schemaname='public' and tablename in ('supplier_price_lists','supplier_price_list_items','supplier_price_list_tiers','supplier_price_list_events')),'participant read policies exist for every price table');
select ok((select bool_and(not has_table_privilege('anon',c.oid,'SELECT') and has_table_privilege('authenticated',c.oid,'SELECT') and not has_table_privilege('authenticated',c.oid,'INSERT') and not has_table_privilege('authenticated',c.oid,'UPDATE')) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname in ('supplier_price_lists','supplier_price_list_items','supplier_price_list_tiers','supplier_price_list_events')),'price list tables are read-only to authenticated clients and hidden from anon');
select ok(not has_function_privilege('anon','public.publish_lokli_supplier_price_list(uuid,uuid,text,date,date,text,jsonb)','EXECUTE') and has_function_privilege('authenticated','public.publish_lokli_supplier_price_list(uuid,uuid,text,date,date,text,jsonb)','EXECUTE'),'price list publishing RPC is authenticated-only');
select ok(not (select prosecdef from pg_proc where oid='public.publish_lokli_supplier_price_list(uuid,uuid,text,date,date,text,jsonb)'::regprocedure),'public publishing wrapper is SECURITY INVOKER');
select alike(pg_get_functiondef('private.publish_lokli_supplier_price_list(uuid,uuid,text,date,date,text,jsonb)'::regprocedure),'%has_org_role%','price publishing verifies supplier organisation membership');
select alike(pg_get_functiondef('private.publish_lokli_supplier_price_list(uuid,uuid,text,date,date,text,jsonb)'::regprocedure),'%supplier_product_catalogue_mappings%','price publishing restricts SKUs to the supplier catalogue');
select alike(
  pg_get_functiondef('private.publish_lokli_supplier_price_list(uuid,uuid,text,date,date,text,jsonb)'::regprocedure),
  '%pg_advisory_xact_lock%',
  'concurrent publications serialize revision allocation for the same supplier, retailer scope and list name'
);

select * from finish();
rollback;