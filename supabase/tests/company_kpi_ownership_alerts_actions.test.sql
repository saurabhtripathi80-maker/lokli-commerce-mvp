begin;
select plan(12);

select ok(exists(select 1 from information_schema.columns where table_schema='private' and table_name='company_kpi_targets' and column_name='owner_user_id'),'KPI target supports an accountable owner');
select ok(exists(select 1 from information_schema.columns where table_schema='private' and table_name='company_kpi_targets' and column_name='warning_threshold_pct'),'KPI target supports warning thresholds');
select ok(exists(select 1 from information_schema.columns where table_schema='private' and table_name='company_kpi_targets' and column_name='critical_threshold_pct'),'KPI target supports critical thresholds');
select ok(to_regclass('private.company_kpi_actions') is not null,'corrective action storage exists');
select ok((select relrowsecurity from pg_class where oid='private.company_kpi_actions'::regclass),'corrective action table has RLS enabled');
select ok(has_function_privilege('authenticated','public.list_lokli_company_kpi_actions(uuid)','EXECUTE') and not has_function_privilege('anon','public.list_lokli_company_kpi_actions(uuid)','EXECUTE'),'action listing is authenticated-only');
select ok(has_function_privilege('authenticated','public.upsert_lokli_company_kpi_action(uuid,text,text,text,text,uuid,date,uuid)','EXECUTE') and not has_function_privilege('anon','public.upsert_lokli_company_kpi_action(uuid,text,text,text,text,uuid,date,uuid)','EXECUTE'),'action writes are authenticated-only');
select ok(position('kpi.manage' in pg_get_functiondef('public.upsert_lokli_company_kpi_action(uuid,text,text,text,text,uuid,date,uuid)'::regprocedure))>0,'action writes require KPI management permission');
select ok(position('kpi.manage' in pg_get_functiondef('public.upsert_lokli_company_kpi_target(text,text,text,numeric,text,text,boolean,uuid,text,numeric,numeric)'::regprocedure))>0,'target ownership and threshold changes require KPI management permission');
select ok(position('critical_threshold_pct' in pg_get_functiondef('public.list_lokli_company_kpi_targets()'::regprocedure))>0,'target listing exposes threshold settings');
select ok(position('owner_user_id' in pg_get_functiondef('public.list_lokli_company_kpi_targets()'::regprocedure))>0,'target listing exposes ownership');
select ok(position('company_admin.kpi_action.upsert' in pg_get_functiondef('public.upsert_lokli_company_kpi_action(uuid,text,text,text,text,uuid,date,uuid)'::regprocedure))>0,'corrective action changes are audit logged');

select * from finish();
rollback;
