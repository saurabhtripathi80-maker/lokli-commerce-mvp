begin;
select plan(5);
select has_function('public','create_lokli_store_for_organization',array['uuid','text','text','text','text','text','text','numeric'],'Retailer multi-branch creation RPC exists');
select ok(position('organization owner or admin' in pg_get_functiondef('public.create_lokli_store_for_organization(uuid,text,text,text,text,text,text,numeric)'::regprocedure))>0,'Only organisation owners and admins can create branches');
select ok(position('store_memberships' in pg_get_functiondef('public.create_lokli_store_for_organization(uuid,text,text,text,text,text,text,numeric)'::regprocedure))>0,'New branch receives store-scoped owner/admin memberships');
select ok(not has_function_privilege('anon','public.create_lokli_store_for_organization(uuid,text,text,text,text,text,text,numeric)','EXECUTE'),'Anonymous users cannot create branches');
select ok(has_function_privilege('authenticated','public.create_lokli_store_for_organization(uuid,text,text,text,text,text,text,numeric)','EXECUTE'),'Authenticated users can call the permission-checked branch creation RPC');
select * from finish();
rollback;
