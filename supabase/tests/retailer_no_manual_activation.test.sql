begin;

select plan(4);

select has_function(
  'public',
  'create_lokli_organization',
  array['text','text','text','text'],
  'organization creation function remains available'
);

select ok(
  position(
    'case when p_organization_type = ''retailer'' then ''active'' else ''pending'' end'
    in pg_get_functiondef('public.create_lokli_organization(text,text,text,text)'::regprocedure)
  ) > 0,
  'retailer organisations start active while supplier and brand organisations retain pending onboarding'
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
