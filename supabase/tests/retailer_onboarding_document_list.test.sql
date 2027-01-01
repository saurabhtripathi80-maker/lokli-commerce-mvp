begin;
select plan(5);
select has_function('public','list_lokli_retailer_store_onboarding_documents',array['uuid'],'Retailer document list RPC exists');
select ok(not has_function_privilege('anon','public.list_lokli_retailer_store_onboarding_documents(uuid)','EXECUTE'),'Anonymous users cannot list retailer onboarding documents');
select ok(has_function_privilege('authenticated','public.list_lokli_retailer_store_onboarding_documents(uuid)','EXECUTE'),'Authenticated users can call the permission-checked document list RPC');
select ok(position('store_memberships' in pg_get_functiondef('public.list_lokli_retailer_store_onboarding_documents(uuid)'::regprocedure))>0,'Document list checks active store-scoped membership');
select ok(position('private.company_store_onboarding_documents' in pg_get_functiondef('public.list_lokli_retailer_store_onboarding_documents(uuid)'::regprocedure))>0,'Document list reads private metadata only through the scoped RPC');
select * from finish();
rollback;
