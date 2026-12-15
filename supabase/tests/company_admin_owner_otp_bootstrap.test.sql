begin;

select plan(14);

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
  not has_function('public', 'claim_lokli_company_admin_bootstrap', array[]::text[]),
  'old no-argument claim function is removed'
);

select ok(
  not has_function('public', 'prepare_lokli_company_admin_bootstrap', array['text']::text[]),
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
  has_function_privilege('authenticated', 'public.claim_lokli_company_admin_bootstrap(text)', 'EXECUTE'),
  'authenticated users may invoke the guarded OTP claim function'
);

select ok(
  not has_function_privilege('anon', 'public.claim_lokli_company_admin_bootstrap(text)', 'EXECUTE'),
  'anonymous users cannot claim Super Admin'
);

select ok(
  has_function_privilege('service_role', 'private.configure_lokli_company_admin_owner(text,text,text)', 'EXECUTE'),
  'only privileged service role can configure the private owner identity'
);

select has_function(
  'public',
  'lokli_company_admin_bootstrap_ready',
  array[]::text[],
  'non-sensitive bootstrap readiness probe exists'
);

select ok(
  has_function_privilege('anon', 'public.lokli_company_admin_bootstrap_ready()', 'EXECUTE'),
  'anonymous users may read only the boolean bootstrap readiness state'
);

select ok(
  not has_table('private', 'company_admin_bootstrap_allowlist'),
  'old fixed-email bootstrap allowlist is removed'
);

select ok(
  not has_table('private', 'company_admin_owner_bootstrap_config'),
  'superseded phone-only owner config is not present'
);

select * from finish();
rollback;
