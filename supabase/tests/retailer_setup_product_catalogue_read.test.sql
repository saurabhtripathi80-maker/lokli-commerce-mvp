begin;
select plan(8);

insert into auth.users
  (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
values
  ('d5400000-0000-4000-8000-000000000001','authenticated','authenticated','setup-catalogue-owner@lokli.invalid','',now(),'{}'::jsonb,'{}'::jsonb),
  ('d5400000-0000-4000-8000-000000000002','authenticated','authenticated','setup-catalogue-other@lokli.invalid','',now(),'{}'::jsonb,'{}'::jsonb);

insert into public.organizations(id,name,organization_type,status,created_by)
values
  ('d5400000-0000-4000-8000-000000000010','Setup catalogue org','retailer','pending','d5400000-0000-4000-8000-000000000001'),
  ('d5400000-0000-4000-8000-000000000020','Other catalogue org','retailer','active','d5400000-0000-4000-8000-000000000002');

insert into public.organization_memberships(organization_id,user_id,role,status)
values
  ('d5400000-0000-4000-8000-000000000010','d5400000-0000-4000-8000-000000000001','owner','active'),
  ('d5400000-0000-4000-8000-000000000020','d5400000-0000-4000-8000-000000000002','owner','active');

insert into public.stores(id,organization_id,name,status,created_by)
values
  ('d5400000-0000-4000-8000-000000000011','d5400000-0000-4000-8000-000000000010','Draft setup store','draft','d5400000-0000-4000-8000-000000000001'),
  ('d5400000-0000-4000-8000-000000000021','d5400000-0000-4000-8000-000000000020','Other active store','active','d5400000-0000-4000-8000-000000000002');

insert into public.store_memberships(store_id,organization_id,user_id,role,status,created_by)
values
  ('d5400000-0000-4000-8000-000000000011','d5400000-0000-4000-8000-000000000010','d5400000-0000-4000-8000-000000000001','owner','active','d5400000-0000-4000-8000-000000000001'),
  ('d5400000-0000-4000-8000-000000000021','d5400000-0000-4000-8000-000000000020','d5400000-0000-4000-8000-000000000002','owner','active','d5400000-0000-4000-8000-000000000002');

insert into public.products(id,category_id,title,brand_name,status,owner_store_id)
values
  ('d5400000-0000-4000-8000-000000000031',null,'Draft Store Product','Local','active','d5400000-0000-4000-8000-000000000011'),
  ('d5400000-0000-4000-8000-000000000032',null,'Other Store Secret','Local','active','d5400000-0000-4000-8000-000000000021');

select ok(has_function_privilege('authenticated','public.get_lokli_retailer_setup_products_v1(uuid)','EXECUTE'),
  'authenticated can execute the setup catalogue RPC');
select ok(not has_function_privilege('anon','public.get_lokli_retailer_setup_products_v1(uuid)','EXECUTE'),
  'anon cannot execute the setup catalogue RPC');
select ok(not exists (
  select 1
  from pg_proc p
  cross join lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) acl
  where p.oid='public.get_lokli_retailer_setup_products_v1(uuid)'::regprocedure
    and acl.grantee=0
    and acl.privilege_type='EXECUTE'
), 'PUBLIC cannot execute the setup catalogue RPC');

set local role authenticated;
select set_config('request.jwt.claim.sub','d5400000-0000-4000-8000-000000000001',true);

select is(
  (select count(*)::int from public.get_lokli_retailer_setup_products_v1('d5400000-0000-4000-8000-000000000011')),
  1,
  'draft store owner can read the store setup catalogue'
);
select is(
  (select id from public.get_lokli_retailer_setup_products_v1('d5400000-0000-4000-8000-000000000011') limit 1),
  'd5400000-0000-4000-8000-000000000031'::uuid,
  'RPC returns the exact product owned by the requested store'
);
select is(
  (select count(*)::int from public.get_lokli_retailer_setup_products_v1('d5400000-0000-4000-8000-000000000021')),
  0,
  'owner cannot read another retailer store catalogue'
);
select is(
  (select count(*)::int from public.get_lokli_retailer_setup_products_v1('00000000-0000-4000-8000-000000000099')),
  0,
  'unknown store UUID returns no catalogue rows'
);

reset role;
select * from finish();
rollback;
