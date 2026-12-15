begin;
select plan(8);

select ok(
  has_function_privilege('authenticated','public.get_lokli_company_kpi_actuals()','EXECUTE')
  and not has_function_privilege('anon','public.get_lokli_company_kpi_actuals()','EXECUTE'),
  'KPI actuals RPC is authenticated-only'
);
select ok(
  not has_table_privilege('anon','private.company_kpi_targets','SELECT')
  and not has_table_privilege('authenticated','private.company_kpi_targets','SELECT')
  and not has_table_privilege('service_role','private.company_kpi_targets','SELECT'),
  'KPI targets remain private and are not directly readable by API roles'
);
select ok(
  position('auth.uid' in lower(pg_get_functiondef('public.get_lokli_company_kpi_actuals()'::regprocedure)))>0
  and position('kpi.read' in lower(pg_get_functiondef('public.get_lokli_company_kpi_actuals()'::regprocedure)))>0
  and position('grand_total_paise' in lower(pg_get_functiondef('public.get_lokli_company_kpi_actuals()'::regprocedure)))>0,
  'KPI actuals are bound to the current Company Admin and documented commerce source columns'
);

insert into auth.users(id,aud,role,email,encrypted_password,raw_app_meta_data,raw_user_meta_data)
values
 ('99999999-9999-4999-8999-999999999999','authenticated','authenticated','kpi-admin@example.test','','{"lokli_identity_type":"company_staff"}','{}'),
 ('aaaaaaaa-1111-4111-8111-111111111111','authenticated','authenticated','kpi-outsider@example.test','','{}','{}');

insert into private.company_admin_grants(user_id,staff_role,permissions,grant_reason)
values ('99999999-9999-4999-8999-999999999999','analytics_kpi_admin',
  array['kpi.read']::text[],'KPI actuals regression test access');

create temporary table company_kpi_actuals_baseline on commit drop as
select
  (select count(*)::numeric from public.organizations where organization_type='retailer' and status='active') as active_retailers,
  (select count(*)::numeric from public.organizations where organization_type='supplier' and status='active') as active_suppliers;

insert into public.organizations(id,name,organization_type,status,created_by)
values
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','KPI Active Retailer','retailer','active','aaaaaaaa-1111-4111-8111-111111111111'),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','KPI Active Supplier','supplier','active','aaaaaaaa-1111-4111-8111-111111111111'),
 ('cccccccc-cccc-4ccc-8ccc-cccccccccccc','KPI Inactive Retailer','retailer','pending','aaaaaaaa-1111-4111-8111-111111111111');

insert into private.company_kpi_targets(metric_key,display_name,description,target_value,unit,period,is_active,created_by,updated_by)
values
 ('retailers.active','Active retailers','Active retailer organizations',5,'count','monthly',true,'99999999-9999-4999-8999-999999999999','99999999-9999-4999-8999-999999999999'),
 ('suppliers.active','Active suppliers','Active supplier organizations',4,'count','monthly',true,'99999999-9999-4999-8999-999999999999','99999999-9999-4999-8999-999999999999'),
 ('custom.manual','Manual KPI','No integrated source yet',10,'count','monthly',true,'99999999-9999-4999-8999-999999999999','99999999-9999-4999-8999-999999999999'),
 ('retailers.inactive-test','Inactive KPI target','Must not appear in actuals',1,'count','monthly',false,'99999999-9999-4999-8999-999999999999','99999999-9999-4999-8999-999999999999');

select set_config('request.jwt.claim.role','authenticated',true);
select set_config('request.jwt.claim.sub','99999999-9999-4999-8999-999999999999',true);
select is(
  (select actual_value from public.get_lokli_company_kpi_actuals() where metric_key='retailers.active'),
  (select active_retailers + 1 from company_kpi_actuals_baseline),
  'active retailer actual counts only active retailer organizations'
);
select is(
  (select actual_value from public.get_lokli_company_kpi_actuals() where metric_key='suppliers.active'),
  (select active_suppliers + 1 from company_kpi_actuals_baseline),
  'active supplier actual counts only active supplier organizations'
);
select ok(
  (select actual_value is null and source_status='not_supported'
   from public.get_lokli_company_kpi_actuals() where metric_key='custom.manual'),
  'unsupported manual KPI remains explicitly unmeasured instead of showing a fabricated zero'
);
select is(
  (select count(*)::integer from public.get_lokli_company_kpi_actuals()),
  3,
  'inactive KPI targets are excluded from the live actuals response'
);

select set_config('request.jwt.claim.sub','aaaaaaaa-1111-4111-8111-111111111111',true);
select throws_ok(
  $$select * from public.get_lokli_company_kpi_actuals()$$,
  '42501','Company KPI read permission required',
  'ordinary participant cannot query Company Admin KPI actuals'
);

select * from finish();
rollback;
