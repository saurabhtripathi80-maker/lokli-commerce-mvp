begin;
select plan(17);

select ok(to_regclass('private.company_admin_notification_state') is not null,
  'per-admin notification read state is stored in private schema');
select ok(to_regclass('private.company_admin_notification_preferences') is not null,
  'per-admin notification preferences are stored in private schema');
select ok(
  not has_table_privilege('anon','private.company_admin_notification_state','SELECT')
  and not has_table_privilege('authenticated','private.company_admin_notification_state','SELECT')
  and not has_table_privilege('authenticated','private.company_admin_notification_state','INSERT'),
  'browser roles cannot directly access notification state');
select ok(
  has_function_privilege('authenticated','public.list_lokli_company_admin_notifications()','EXECUTE')
  and not has_function_privilege('anon','public.list_lokli_company_admin_notifications()','EXECUTE'),
  'notification listing is available only to authenticated sessions');
select ok(
  has_function_privilege('authenticated','public.set_lokli_company_admin_notification_read(text,boolean)','EXECUTE')
  and not has_function_privilege('anon','public.set_lokli_company_admin_notification_read(text,boolean)','EXECUTE'),
  'read state changes are authenticated only');
select ok(
  has_function_privilege('authenticated','public.set_lokli_company_admin_notification_preference(text,boolean)','EXECUTE')
  and not has_function_privilege('anon','public.set_lokli_company_admin_notification_preference(text,boolean)','EXECUTE'),
  'preference changes are authenticated only');
select ok(
  (select prosecdef from pg_proc where oid='public.list_lokli_company_admin_notifications()'::regprocedure)
  and position('company_admin_grants' in pg_get_functiondef('public.list_lokli_company_admin_notifications()'::regprocedure)) > 0,
  'notification listing verifies active Company Admin access');
select ok(
  position('auth.uid()' in pg_get_functiondef('public.set_lokli_company_admin_notification_read(text,boolean)'::regprocedure)) > 0,
  'read state is scoped to the current Admin identity');
select ok(
  position('auth.uid()' in pg_get_functiondef('public.set_lokli_company_admin_notification_preference(text,boolean)'::regprocedure)) > 0,
  'preferences are scoped to the current Admin identity');

select ok(
  position('manufacturer_onboarding' in pg_get_functiondef('public.list_lokli_company_admin_notifications()'::regprocedure)) > 0,
  'manufacturer onboarding is included in the live alert source');
select ok(
  position('supplier_dispatch' in pg_get_functiondef('public.list_lokli_company_admin_notifications()'::regprocedure)) > 0
  and position('expected_delivery_date' in pg_get_functiondef('public.list_lokli_company_admin_notifications()'::regprocedure)) > 0,
  'overdue supplier dispatch alerts use expected delivery dates');
select ok(
  position('manufacturer_onboarding' in pg_get_functiondef('public.set_lokli_company_admin_notification_preference(text,boolean)'::regprocedure)) > 0
  and position('supplier_dispatch' in pg_get_functiondef('public.set_lokli_company_admin_notification_preference(text,boolean)'::regprocedure)) > 0,
  'new notification categories support per-admin preferences');
select ok(
  position('manufacturer_onboarding' in pg_get_functiondef('public.set_lokli_company_admin_notification_read(text,boolean)'::regprocedure)) > 0
  and position('supplier_dispatch' in pg_get_functiondef('public.set_lokli_company_admin_notification_read(text,boolean)'::regprocedure)) > 0,
  'new notification categories support per-admin read state');
select ok(
  position('store_onboarding' in pg_get_functiondef('public.list_lokli_company_admin_notifications()'::regprocedure)) > 0
  and position('company_store_onboarding_reviews' in pg_get_functiondef('public.list_lokli_company_admin_notifications()'::regprocedure)) > 0,
  'retailer store onboarding queue is included in live Admin alerts');
select ok(
  position('store_onboarding' in pg_get_functiondef('public.set_lokli_company_admin_notification_preference(text,boolean)'::regprocedure)) > 0
  and exists(select 1 from pg_constraint where conrelid='private.company_admin_notification_preferences'::regclass and pg_get_constraintdef(oid) like '%store_onboarding%'),
  'store onboarding supports per-admin notification preferences');
select ok(
  position('store_onboarding' in pg_get_functiondef('public.set_lokli_company_admin_notification_read(text,boolean)'::regprocedure)) > 0,
  'store onboarding notifications support per-admin read state');
select ok(
  position('store_onboarding' in pg_get_functiondef('public.list_lokli_company_admin_notifications()'::regprocedure)) > 0,
  'store onboarding alerts are returned with a distinct notification category');
select * from finish();
rollback;
