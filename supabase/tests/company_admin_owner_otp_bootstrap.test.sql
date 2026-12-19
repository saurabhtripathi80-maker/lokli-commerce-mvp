begin;

select plan(16);

select has_table(
  'private',
  'company_admin_bootstrap_owner',
  'private owner bootstrap configuration table exists'
);

select has_function(
  'public',
  'claim_lokli_company_admin_bootstrap',
  array['text'],
  'OTP-gated owner claim function exists'
);

select ok(
  to_regprocedure('public.claim_lokli_company_admin_bootstrap()') is null,
  'old no-argument claim function is removed'
);

select ok(
  to_regprocedure('public.prepare_lokli_company_admin_bootstrap(text)') is null,
  'old fixed-email preparation function is removed'
);

select ok(
  not has_table_privilege('anon', 'private.company_admin_bootstrap_owner', 'SELECT'),
  'anonymous users cannot read owner PII'
);

select ok(
  not has_table_privilege('authenticated', 'private.company_admin_bootstrap_owner', 'SELECT'),
  'authenticated users cannot read owner PII'
);

select ok(
  not has_table_privilege('service_role', 'private.company_admin_bootstrap_owner', 'SELECT'),
  'service role cannot bypass audited/configuration functions with table reads'
);

select ok(
  not has_function_privilege('authenticated', 'public.claim_lokli_company_admin_bootstrap(text)', 'EXECUTE'),
  'legacy OTP claim RPC is no longer executable by authenticated users'
);

select ok(
  not has_function_privilege('anon', 'public.claim_lokli_company_admin_bootstrap(text)', 'EXECUTE'),
  'anonymous users cannot claim Super Admin'
);

select ok(
  has_function_privilege('service_role', 'private.configure_lokli_company_admin_owner(text,text,text)', 'EXECUTE')
  and has_function_privilege('postgres', 'private.configure_lokli_company_admin_owner(text,text,text)', 'EXECUTE'),
  'only privileged service role can configure the private owner identity'
);

select has_function(
  'public',
  'lokli_company_admin_bootstrap_ready',
  array[]::text[],
  'non-sensitive bootstrap readiness probe exists'
);

select ok(
  not has_function_privilege('anon', 'public.lokli_company_admin_bootstrap_ready()', 'EXECUTE'),
  'legacy OTP readiness RPC is no longer executable by anonymous users'
);

select ok(
  to_regclass('private.company_admin_bootstrap_allowlist') is null,
  'old fixed-email bootstrap allowlist is removed'
);

select ok(
  to_regclass('private.company_admin_owner_bootstrap_config') is null,
  'superseded phone-only owner config is not present'
);

select has_function(
  'public',
  'lokli_company_admin_bootstrap_email_matches',
  array['text'],
  'owner email eligibility check exists'
);

select ok(
  not has_function_privilege('anon', 'public.lokli_company_admin_bootstrap_email_matches(text)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.lokli_company_admin_bootstrap_email_matches(text)', 'EXECUTE'),
  'legacy owner-email eligibility RPC is no longer executable by browser roles'
);

select * from finish();
rollback;
