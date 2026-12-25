begin;
select plan(6);

select has_column('public','supplier_onboarding_details','business_type','business_type is available for unified onboarding');
select has_column('public','supplier_onboarding_details','connection_model','connection model is stored structurally');
select has_column('public','supplier_onboarding_details','dispatch_responsibility','dispatch responsibility is stored structurally');

select lives_ok($$insert into public.supplier_onboarding_details(organization_id,business_type,connection_model,dispatch_responsibility)
select id,'manufacturer_distributor','both','assigned_distributor' from public.organizations limit 1
on conflict (organization_id) do update set business_type=excluded.business_type,connection_model=excluded.connection_model,dispatch_responsibility=excluded.dispatch_responsibility$$,
'valid onboarding configuration values are accepted');

select throws_ok($$update public.supplier_onboarding_details set connection_model='invalid' where organization_id=(select organization_id from public.supplier_onboarding_details limit 1)$$,
'23514',null,'invalid connection model is rejected');

select throws_ok($$update public.supplier_onboarding_details set dispatch_responsibility='invalid' where organization_id=(select organization_id from public.supplier_onboarding_details limit 1)$$,
'23514',null,'invalid dispatch responsibility is rejected');

select * from finish();
rollback;
