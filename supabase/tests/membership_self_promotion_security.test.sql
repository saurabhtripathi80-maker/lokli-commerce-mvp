begin;
select plan(12);

select ok(
  not (pg_get_expr(pol.polqual, pol.polrelid) like '%user_id%')
  and not (pg_get_expr(pol.polwithcheck, pol.polrelid) like '%user_id%'),
  'organization membership updates are not granted to the invited user directly'
)
from pg_policy pol
where pol.polrelid='public.organization_memberships'::regclass
  and pol.polname='organization_memberships_update_invite_or_admin';

select ok(
  not (pg_get_expr(pol.polqual, pol.polrelid) like '%user_id%')
  and not (pg_get_expr(pol.polwithcheck, pol.polrelid) like '%user_id%'),
  'store membership updates are not granted to the invited user directly'
)
from pg_policy pol
where pol.polrelid='public.store_memberships'::regclass
  and pol.polname='store_memberships_update_org_or_store_admins';

select ok(
  position('email_confirmed_at' in pg_get_functiondef('public.accept_lokli_organization_email_invitations()'::regprocedure))>0
  and position('i.role' in pg_get_functiondef('public.accept_lokli_organization_email_invitations()'::regprocedure))>0,
  'organization invitation acceptance verifies the email and applies the invitation role'
);
select ok(
  position('email_confirmed_at' in pg_get_functiondef('public.accept_lokli_store_email_invitations()'::regprocedure))>0
  and position('i.role' in pg_get_functiondef('public.accept_lokli_store_email_invitations()'::regprocedure))>0,
  'store invitation acceptance verifies the email and applies the invitation role'
);

select ok(
  (select prosecdef from pg_proc where oid='public.accept_lokli_organization_email_invitations()'::regprocedure),
  'organization invitation acceptance is SECURITY DEFINER'
);
select ok(
  (select prosecdef from pg_proc where oid='public.accept_lokli_store_email_invitations()'::regprocedure),
  'store invitation acceptance is SECURITY DEFINER'
);

select ok(
  has_function_privilege('authenticated','public.accept_lokli_organization_email_invitations()','EXECUTE')
  and not has_function_privilege('anon','public.accept_lokli_organization_email_invitations()','EXECUTE'),
  'only authenticated users can invoke organization invitation acceptance'
);
select ok(
  has_function_privilege('authenticated','public.accept_lokli_store_email_invitations()','EXECUTE')
  and not has_function_privilege('anon','public.accept_lokli_store_email_invitations()','EXECUTE'),
  'only authenticated users can invoke store invitation acceptance'
);

select ok(
  position('role <> ''owner''' in pg_get_expr(pol.polqual,pol.polrelid))>0
  and position('has_org_role' in pg_get_expr(pol.polqual,pol.polrelid))>0,
  'organization membership updates remain limited to organization managers and non-owner roles'
)
from pg_policy pol
where pol.polrelid='public.organization_memberships'::regclass
  and pol.polname='organization_memberships_update_invite_or_admin';

select ok(
  position('role <> ''owner''' in pg_get_expr(pol.polqual,pol.polrelid))>0
  and position('has_store_role' in pg_get_expr(pol.polqual,pol.polrelid))>0,
  'store membership updates remain limited to organization/store managers and non-owner roles'
)
from pg_policy pol
where pol.polrelid='public.store_memberships'::regclass
  and pol.polname='store_memberships_update_org_or_store_admins';

select ok(
  position('role <> ''owner''' in pg_get_expr(pol.polwithcheck,pol.polrelid))>0
  and position('has_org_role' in pg_get_expr(pol.polwithcheck,pol.polrelid))>0,
  'organization membership WITH CHECK prevents self-promotion and owner assignment'
)
from pg_policy pol
where pol.polrelid='public.organization_memberships'::regclass
  and pol.polname='organization_memberships_update_invite_or_admin';

select ok(
  position('role <> ''owner''' in pg_get_expr(pol.polwithcheck,pol.polrelid))>0
  and position('has_store_role' in pg_get_expr(pol.polwithcheck,pol.polrelid))>0,
  'store membership WITH CHECK prevents self-promotion and owner assignment'
)
from pg_policy pol
where pol.polrelid='public.store_memberships'::regclass
  and pol.polname='store_memberships_update_org_or_store_admins';

select * from finish();
rollback;
