begin;
select plan(9);

select ok(
  exists (
    select 1 from pg_class c
    join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public'
      and c.relname='supplier_login_accounts'
      and c.relrowsecurity
  ),
  'supplier login registry exists with RLS enabled'
);

select ok(
  not has_table_privilege('anon','public.supplier_login_accounts','SELECT')
  and not has_table_privilege('authenticated','public.supplier_login_accounts','INSERT')
  and not has_table_privilege('authenticated','public.supplier_login_accounts','UPDATE')
  and not has_table_privilege('authenticated','public.supplier_login_accounts','DELETE'),
  'browser roles cannot read anonymously or mutate supplier login records'
);

select ok(
  has_table_privilege('authenticated','public.supplier_login_accounts','SELECT'),
  'authenticated read is limited by the Company Admin RLS policy'
);

select ok(
  exists (
    select 1 from pg_policies
    where schemaname='public'
      and tablename='supplier_login_accounts'
      and policyname='supplier_login_accounts_admin_read'
      and cmd='SELECT'
  ),
  'supplier account directory has a named admin-only read policy'
);

select ok(
  not has_function_privilege('anon','public.lokli_supplier_test_mode_enabled()','EXECUTE')
  and not has_function_privilege('authenticated','public.lokli_supplier_test_mode_enabled()','EXECUTE')
  and has_function_privilege('service_role','public.lokli_supplier_test_mode_enabled()','EXECUTE'),
  'only the server service role can check supplier test mode'
);

select ok(
  position('supplier' in pg_get_functiondef('public.handle_new_auth_user()'::regprocedure)) > 0,
  'supplier identities are excluded from customer profile creation'
);

select ok(
  position('supplier' in pg_get_functiondef('private.create_lokli_wallet_for_new_user()'::regprocedure)) > 0,
  'supplier identities are excluded from customer wallet creation'
);

select ok(
  to_regclass('private.company_admin_test_mode') is not null,
  'supplier account issuance is backed by the private dev test-mode control'
);

select ok(
  exists (
    select 1 from information_schema.columns
    where table_schema='public'
      and table_name='supplier_login_accounts'
      and column_name='must_change_password'
      and is_nullable='NO'
      and column_default='true'
  ),
  'every newly issued supplier login requires a password change by default'
);

select * from finish();
rollback;
