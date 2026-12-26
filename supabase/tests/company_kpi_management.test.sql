begin;
select plan(8);

select ok(
  exists (
    select 1 from pg_constraint
    where conrelid='private.company_kpi_targets'::regclass
      and conname='company_kpi_targets_metric_period_key'
      and pg_get_constraintdef(oid)='UNIQUE (metric_key, period)'
  ),
  'KPI targets are unique by metric and reporting period'
);

select ok(
  not exists (
    select 1 from pg_constraint
    where conrelid='private.company_kpi_targets'::regclass
      and conname='company_kpi_targets_metric_key_key'
  ),
  'legacy single-period uniqueness constraint is removed'
);

select ok(
  has_function_privilege('authenticated','public.upsert_lokli_company_kpi_target(text,text,text,numeric,text,text,boolean,uuid,text,numeric,numeric)','EXECUTE')
  and not has_function_privilege('anon','public.upsert_lokli_company_kpi_target(text,text,text,numeric,text,text,boolean,uuid,text,numeric,numeric)','EXECUTE'),
  'KPI target writes are authenticated-only'
);

select ok(
  position('onconflict(metric_key,period)' in regexp_replace(lower(pg_get_functiondef('public.upsert_lokli_company_kpi_target(text,text,text,numeric,text,text,boolean,uuid,text,numeric,numeric)'::regprocedure)), '[[:space:]]+', '', 'g')) > 0,
  'target upsert uses the composite metric and period conflict key'
);

insert into auth.users(id,aud,role,email,encrypted_password,raw_app_meta_data,raw_user_meta_data)
values ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','authenticated','authenticated','kpi-manage@example.test','','{"lokli_identity_type":"company_staff"}','{}');

insert into private.company_admin_grants(user_id,staff_role,permissions,grant_reason)
values ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','analytics_kpi_admin',
  array['kpi.read','kpi.manage']::text[],'KPI multi-period regression test');

select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claim.sub','eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',true);

select lives_ok(
  $$select public.upsert_lokli_company_kpi_target('orders.count','Orders','Daily order target',25,'orders','daily',true)$$,
  'daily target can be created'
);

select lives_ok(
  $$select public.upsert_lokli_company_kpi_target('orders.count','Orders','Monthly order target',500,'orders','monthly',true)$$,
  'monthly target can coexist with daily target for the same KPI'
);

select is(
  (select count(*)::integer from public.list_lokli_company_kpi_targets() where metric_key='orders.count'),
  2,
  'target listing returns both reporting periods'
);

select is(
  (select count(*)::integer from private.company_admin_audit_events
   where actor_user_id='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
     and action='company_admin.kpi_target.upsert'),
  2,
  'each KPI target change is audit logged'
);

select * from finish();
rollback;
