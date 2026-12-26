begin;
select plan(9);

select has_function('public','admin_set_lokli_manufacturer_status',array['uuid','text','text'],
  'Manufacturer lifecycle control RPC exists');

select ok(
  not has_function_privilege('anon','public.admin_set_lokli_manufacturer_status(uuid,text,text)','EXECUTE')
  and has_function_privilege('authenticated','public.admin_set_lokli_manufacturer_status(uuid,text,text)','EXECUTE'),
  'Manufacturer lifecycle RPC is authenticated-only');

select ok(
  (select prosecdef from pg_proc where oid='public.admin_set_lokli_manufacturer_status(uuid,text,text)'::regprocedure),
  'Manufacturer lifecycle RPC runs with controlled definer privileges');

select ok(
  position('platform.manage' in pg_get_functiondef('public.admin_set_lokli_manufacturer_status(uuid,text,text)'::regprocedure)) > 0,
  'Manufacturer lifecycle action requires platform management permission');

select ok(
  position('company_admin.manufacturer.status_changed' in pg_get_functiondef('public.admin_set_lokli_manufacturer_status(uuid,text,text)'::regprocedure)) > 0
  and position('company_admin_audit_events' in pg_get_functiondef('public.admin_set_lokli_manufacturer_status(uuid,text,text)'::regprocedure)) > 0,
  'Manufacturer lifecycle changes are audit logged with before and after state');

select ok(
  position('char_length(btrim(p_reason)) < 5' in pg_get_functiondef('public.admin_set_lokli_manufacturer_status(uuid,text,text)'::regprocedure)) > 0,
  'Manufacturer lifecycle changes require a meaningful reason');

select ok(
  position('private.manufacturer_profiles' in pg_get_functiondef('public.admin_set_lokli_manufacturer_status(uuid,text,text)'::regprocedure)) > 0
  and position('public.organizations' in pg_get_functiondef('public.admin_set_lokli_manufacturer_status(uuid,text,text)'::regprocedure)) > 0,
  'Manufacturer profile and organisation lifecycle stay synchronized');

select ok(
  position('p_status not in (''approved'',''suspended'')' in pg_get_functiondef('public.admin_set_lokli_manufacturer_status(uuid,text,text)'::regprocedure)) > 0,
  'Only approved and suspended lifecycle states can be set by this control');

select ok(
  position('manufacturer.status_changed' in pg_get_functiondef('public.admin_set_lokli_manufacturer_status(uuid,text,text)'::regprocedure)) > 0,
  'Manufacturer status action uses a dedicated audit event');

select * from finish();
rollback;
