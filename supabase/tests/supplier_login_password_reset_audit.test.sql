begin;
select plan(6);

select ok(
  to_regclass('public.supplier_login_password_reset_audit') is not null,
  'supplier credential reset audit table exists'
);

select ok(
  (select relrowsecurity from pg_class where oid='public.supplier_login_password_reset_audit'::regclass),
  'supplier credential reset audit table has RLS enabled'
);

select ok(
  not has_table_privilege('anon','public.supplier_login_password_reset_audit','SELECT')
  and not has_table_privilege('authenticated','public.supplier_login_password_reset_audit','SELECT')
  and not has_table_privilege('authenticated','public.supplier_login_password_reset_audit','INSERT'),
  'browser roles cannot read or write credential reset audit entries'
);

select ok(
  has_table_privilege('service_role','public.supplier_login_password_reset_audit','INSERT')
  and has_table_privilege('service_role','public.supplier_login_password_reset_audit','SELECT'),
  'only service role has audit table access'
);

select ok(
  exists (select 1 from information_schema.columns where table_schema='public' and table_name='supplier_login_password_reset_audit' and column_name='old_username')
  and exists (select 1 from information_schema.columns where table_schema='public' and table_name='supplier_login_password_reset_audit' and column_name='username')
  and exists (select 1 from information_schema.columns where table_schema='public' and table_name='supplier_login_password_reset_audit' and column_name='reset_by'),
  'audit records capture prior and new login IDs and the Admin actor'
);

select ok(
  not exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='supplier_login_password_reset_audit'
      and column_name ilike '%password%'
  ),
  'audit table never stores password material'
);

select * from finish();
rollback;
