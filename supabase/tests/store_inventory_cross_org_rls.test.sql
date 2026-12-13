begin;

select plan(4);

-- Two independent retailer organizations, each with one store and one owner.
-- Fixtures are rolled back; no live or shared test data is changed.
insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('c3200000-0000-4000-8000-000000000001','authenticated','authenticated','store-a-owner@lokli.invalid','',now(),'{}'::jsonb,'{}'::jsonb,now(),now()),
  ('c3200000-0000-4000-8000-000000000002','authenticated','authenticated','store-b-owner@lokli.invalid','',now(),'{}'::jsonb,'{}'::jsonb,now(),now());

insert into public.organizations (id,name,organization_type,status,created_by)
values
  ('c3200000-0000-4000-8000-000000000011','RLS isolation retailer A','retailer','active','c3200000-0000-4000-8000-000000000001'),
  ('c3200000-0000-4000-8000-000000000012','RLS isolation retailer B','retailer','active','c3200000-0000-4000-8000-000000000002');

insert into public.organization_memberships (organization_id,user_id,role,status)
values
  ('c3200000-0000-4000-8000-000000000011','c3200000-0000-4000-8000-000000000001','owner','active'),
  ('c3200000-0000-4000-8000-000000000012','c3200000-0000-4000-8000-000000000002','owner','active');

insert into public.stores (id,organization_id,name,status,created_by)
values
  ('c3200000-0000-4000-8000-000000000021','c3200000-0000-4000-8000-000000000011','RLS isolation store A','active','c3200000-0000-4000-8000-000000000001'),
  ('c3200000-0000-4000-8000-000000000022','c3200000-0000-4000-8000-000000000012','RLS isolation store B','active','c3200000-0000-4000-8000-000000000002');

insert into public.products (id,title,status)
values ('c3200000-0000-4000-8000-000000000031','RLS isolation test product','active');

insert into public.product_skus (id,product_id,sku_code,status)
values ('c3200000-0000-4000-8000-000000000032','c3200000-0000-4000-8000-000000000031','RLS-ISOLATION-SKU','active');

insert into public.store_inventory (store_id,sku_id,on_hand_quantity,reserved_quantity,reorder_level)
values
  ('c3200000-0000-4000-8000-000000000021','c3200000-0000-4000-8000-000000000032',12,0,2),
  ('c3200000-0000-4000-8000-000000000022','c3200000-0000-4000-8000-000000000032',34,0,3);

-- Owner A can see only store A's inventory.
set local role authenticated;
select set_config('request.jwt.claim.sub','c3200000-0000-4000-8000-000000000001',true);
select is(
  (select count(*)::int from public.store_inventory where store_id='c3200000-0000-4000-8000-000000000021'),
  1,
  'retailer owner A can read inventory in their own store'
);
select is(
  (select count(*)::int from public.store_inventory where store_id='c3200000-0000-4000-8000-000000000022'),
  0,
  'retailer owner A cannot read another organization store inventory'
);

-- Owner B has the inverse visibility; access is not accidentally global.
select set_config('request.jwt.claim.sub','c3200000-0000-4000-8000-000000000002',true);
select is(
  (select count(*)::int from public.store_inventory where store_id='c3200000-0000-4000-8000-000000000022'),
  1,
  'retailer owner B can read inventory in their own store'
);
select is(
  (select count(*)::int from public.store_inventory where store_id='c3200000-0000-4000-8000-000000000021'),
  0,
  'retailer owner B cannot read another organization store inventory'
);

reset role;
select * from finish();
rollback;
