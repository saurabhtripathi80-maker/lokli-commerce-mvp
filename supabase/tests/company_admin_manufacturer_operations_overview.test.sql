begin;
select plan(10);

select has_function('public','get_lokli_company_admin_manufacturer_operations',array['uuid'],
  'Manufacturer operations overview RPC exists');

select ok(
  not has_function_privilege('anon','public.get_lokli_company_admin_manufacturer_operations(uuid)','EXECUTE')
  and has_function_privilege('authenticated','public.get_lokli_company_admin_manufacturer_operations(uuid)','EXECUTE'),
  'Manufacturer operations overview is authenticated-only');

select ok(
  (select prosecdef from pg_proc where oid='public.get_lokli_company_admin_manufacturer_operations(uuid)'::regprocedure),
  'Manufacturer operations overview uses controlled definer privileges');

select ok(
  position('platform.read' in pg_get_functiondef('public.get_lokli_company_admin_manufacturer_operations(uuid)'::regprocedure)) > 0,
  'Manufacturer operations overview requires platform read permission');

select ok(
  position('private.manufacturer_profiles' in pg_get_functiondef('public.get_lokli_company_admin_manufacturer_operations(uuid)'::regprocedure)) > 0,
  'Only registered manufacturer organisations can be queried');

select ok(
  position('public.purchase_orders' in pg_get_functiondef('public.get_lokli_company_admin_manufacturer_operations(uuid)'::regprocedure)) > 0
  and position('public.purchase_order_dispatches' in pg_get_functiondef('public.get_lokli_company_admin_manufacturer_operations(uuid)'::regprocedure)) > 0,
  'Purchase orders and dispatches are included');

select ok(
  position('public.purchase_supplier_invoices' in pg_get_functiondef('public.get_lokli_company_admin_manufacturer_operations(uuid)'::regprocedure)) > 0
  and position('paid_amount_paise' in pg_get_functiondef('public.get_lokli_company_admin_manufacturer_operations(uuid)'::regprocedure)) > 0,
  'Invoices and paid/outstanding balances are included');

select ok(
  position('public.supplier_invoice_disputes' in pg_get_functiondef('public.get_lokli_company_admin_manufacturer_operations(uuid)'::regprocedure)) > 0,
  'Supplier invoice disputes are included');

select ok(
  position('limit 25' in lower(pg_get_functiondef('public.get_lokli_company_admin_manufacturer_operations(uuid)'::regprocedure))) > 0,
  'Operational history is bounded for dashboard performance');

select ok(
  position('security definer' in lower(pg_get_functiondef('public.get_lokli_company_admin_manufacturer_operations(uuid)'::regprocedure))) > 0
  and position('set search_path to ''''' in lower(pg_get_functiondef('public.get_lokli_company_admin_manufacturer_operations(uuid)'::regprocedure))) > 0,
  'RPC uses hardened search path');

select * from finish();
rollback;
