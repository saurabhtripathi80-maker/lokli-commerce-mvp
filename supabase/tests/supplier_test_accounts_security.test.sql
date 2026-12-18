begin;

do $$
declare
  v_rls boolean;
  v_policy boolean;
  v_handler text;
begin
  select c.relrowsecurity into v_rls
  from pg_class c
  where c.oid = 'public.supplier_login_accounts'::regclass;
  if v_rls is distinct from true then
    raise exception 'Supplier login account registry must have RLS enabled';
  end if;

  if has_table_privilege('anon', 'public.supplier_login_accounts', 'select') then
    raise exception 'Anonymous users must not read supplier login accounts';
  end if;
  if has_table_privilege('authenticated', 'public.supplier_login_accounts', 'insert')
    or has_table_privilege('authenticated', 'public.supplier_login_accounts', 'update')
    or has_table_privilege('authenticated', 'public.supplier_login_accounts', 'delete') then
    raise exception 'Authenticated clients must not mutate supplier login accounts directly';
  end if;

  select exists (
    select 1 from pg_policies
    where schemaname='public'
      and tablename='supplier_login_accounts'
      and policyname='supplier_login_accounts_admin_read'
      and cmd='SELECT'
  ) into v_policy;
  if not v_policy then
    raise exception 'Company Admin read policy is missing for supplier login accounts';
  end if;

  if has_function_privilege('authenticated', 'public.lokli_supplier_test_mode_enabled()', 'execute')
    or has_function_privilege('anon', 'public.lokli_supplier_test_mode_enabled()', 'execute') then
    raise exception 'Supplier test-mode check must not be callable by browser roles';
  end if;
  if not has_function_privilege('service_role', 'public.lokli_supplier_test_mode_enabled()', 'execute') then
    raise exception 'Edge service role must be able to check supplier test mode';
  end if;

  select pg_get_functiondef('public.handle_new_auth_user()'::regprocedure) into v_handler;
  if position('supplier' in v_handler) = 0 then
    raise exception 'Supplier auth identities must be excluded from customer profile creation';
  end if;

  if position('supplier' in pg_get_functiondef('private.create_lokli_wallet_for_new_user()'::regprocedure)) = 0 then
    raise exception 'Supplier auth identities must be excluded from customer wallet creation';
  end if;
end;
$$;

rollback;
