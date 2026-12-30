begin;
select plan(5);
select ok(
  has_table_privilege('service_role','public.supplier_login_accounts','SELECT')
  and has_table_privilege('service_role','public.supplier_login_accounts','INSERT')
  and has_table_privilege('service_role','public.supplier_login_accounts','UPDATE')
  and has_table_privilege('service_role','public.supplier_login_accounts','DELETE'),
  'supplier login Edge Function has required service-role privileges'
);
select ok(
  has_table_privilege('service_role','public.organizations','SELECT')
  and has_table_privilege('service_role','public.organizations','INSERT')
  and has_table_privilege('service_role','public.organizations','DELETE'),
  'supplier organisation creation and rollback have service-role privileges'
);
select ok(
  has_table_privilege('service_role','public.organization_memberships','SELECT')
  and has_table_privilege('service_role','public.organization_memberships','INSERT')
  and has_table_privilege('service_role','public.organization_memberships','DELETE'),
  'supplier membership creation and rollback have service-role privileges'
);
select ok(
  has_table_privilege('service_role','public.supplier_onboarding_details','SELECT')
  and has_table_privilege('service_role','public.supplier_onboarding_details','INSERT')
  and has_table_privilege('service_role','public.supplier_onboarding_details','UPDATE'),
  'supplier onboarding details upsert has service-role privileges'
);
select ok(
  not has_table_privilege('anon','public.supplier_login_accounts','SELECT')
  and not has_table_privilege('anon','public.supplier_login_accounts','INSERT')
  and not has_table_privilege('authenticated','public.supplier_login_accounts','INSERT')
  and not has_table_privilege('authenticated','public.supplier_login_accounts','UPDATE'),
  'browser roles cannot create or mutate supplier login records directly'
);
select * from finish();
rollback;
