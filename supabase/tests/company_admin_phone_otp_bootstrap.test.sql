begin;
select plan(6);

select ok(
  to_regclass('private.company_admin_owner_bootstrap_config') is not null,
  'private owner phone bootstrap config exists'
);

select ok(
  exists (
    select 1 from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'private'
      and c.relname = 'company_admin_owner_bootstrap_config'
      and c.relrowsecurity
  ),
  'owner bootstrap config has RLS enabled'
);

select ok(
  exists (
    select 1 from private.company_admin_owner_bootstrap_config
    where singleton = true
      and owner_phone_e164 ~ '^\\+91[6-9][0-9]{9}$'
  ),
  'exact Indian owner phone is stored in the private allowlist'
);

select ok(
  to_regprocedure('public.claim_lokli_company_super_admin(text,text)') is not null
  and has_function_privilege('authenticated', 'public.claim_lokli_company_super_admin(text,text)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.claim_lokli_company_super_admin(text,text)', 'EXECUTE')
  and not has_function_privilege('service_role', 'public.claim_lokli_company_super_admin(text,text)', 'EXECUTE'),
  'only authenticated sessions can call the phone-verified owner claim'
);

select ok(
  to_regprocedure('public.prepare_lokli_company_admin_bootstrap(text)') is null
  and to_regprocedure('public.claim_lokli_company_admin_bootstrap()') is null
  and to_regprocedure('private.prepare_company_admin_bootstrap(text)') is null
  and to_regclass('private.company_admin_bootstrap_allowlist') is null,
  'fixed-email bootstrap functions and allowlist are retired'
);

select ok(
  exists (
    select 1 from pg_trigger t
    where t.tgrelid = 'auth.users'::regclass
      and t.tgname = 'company_admin_identity_mark_before_insert'
      and not t.tgisinternal
  ),
  'company staff identity is marked by the owner phone before Auth insert triggers'
);

select * from finish();
rollback;
