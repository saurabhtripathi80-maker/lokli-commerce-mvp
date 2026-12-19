begin;

select plan(6);

select ok(
  exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'organizations'
      and policyname = 'organizations_insert_self'
      and with_check like '%organization_type = ''retailer''::text%'
      and with_check like '%status = ''active''::text%'
  ),
  'RLS permits users to create their own active retailer organisation only'
);

select ok(
  exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'organization_memberships'
      and policyname = 'organization_memberships_insert_owner_or_admin_invite'
      and with_check like '%o.organization_type = ''retailer''::text%'
      and with_check like '%o.status = ''active''::text%'
  ),
  'RLS permits the authenticated creator to become owner of their active retailer organisation'
);

select has_function(
  'public',
  'create_lokli_organization',
  array['text','text','text','text'],
  'organization creation function remains available'
);

select ok(
  position(
    'when p_organization_type in (''retailer'', ''supplier'') then ''active'''
    in pg_get_functiondef('public.create_lokli_organization(text,text,text,text)'::regprocedure)
  ) > 0
  and position(
    'else ''pending'' end'
    in pg_get_functiondef('public.create_lokli_organization(text,text,text,text)'::regprocedure)
  ) > 0,
  'retailer and supplier organisations start active in development while brand onboarding remains pending'
);

select has_function(
  'public',
  'create_lokli_retailer_store',
  array['text','text','text','text','text','text','text','text','text','text','numeric'],
  'retailer store creation function remains available'
);

select ok(
  position('''active''' in pg_get_functiondef('public.create_lokli_retailer_store(text,text,text,text,text,text,text,text,text,text,numeric)'::regprocedure)) > 0
  and position('''draft''' in pg_get_functiondef('public.create_lokli_retailer_store(text,text,text,text,text,text,text,text,text,text,numeric)'::regprocedure)) = 0,
  'retailer stores start active without a manual activation step'
);

select * from finish();

rollback;
