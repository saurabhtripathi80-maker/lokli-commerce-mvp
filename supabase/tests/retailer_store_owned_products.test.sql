begin;
select plan(11);

insert into auth.users
  (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
values
  ('d5300000-0000-4000-8000-000000000001','authenticated','authenticated','custom-product-owner@lokli.invalid','',now(),'{}'::jsonb,'{}'::jsonb),
  ('d5300000-0000-4000-8000-000000000002','authenticated','authenticated','other-store-owner@lokli.invalid','',now(),'{}'::jsonb,'{}'::jsonb);

insert into public.organizations(id,name,organization_type,status,created_by)
values
  ('d5300000-0000-4000-8000-000000000010','Custom product owner org','retailer','active','d5300000-0000-4000-8000-000000000001'),
  ('d5300000-0000-4000-8000-000000000020','Other store org','retailer','active','d5300000-0000-4000-8000-000000000002');

insert into public.product_categories(id,parent_id,name,slug,is_active)
values ('d5300000-0000-4000-8000-000000000030',null,'Test Grocery','test-grocery',true)
on conflict (id) do update set is_active=true;

insert into public.organization_memberships(organization_id,user_id,role,status)
values
  ('d5300000-0000-4000-8000-000000000010','d5300000-0000-4000-8000-000000000001','owner','active'),
  ('d5300000-0000-4000-8000-000000000020','d5300000-0000-4000-8000-000000000002','owner','active');

insert into public.stores(id,organization_id,name,status,created_by)
values
  ('d5300000-0000-4000-8000-000000000011','d5300000-0000-4000-8000-000000000010','Custom product store','active','d5300000-0000-4000-8000-000000000001'),
  ('d5300000-0000-4000-8000-000000000021','d5300000-0000-4000-8000-000000000020','Other store','active','d5300000-0000-4000-8000-000000000002');

insert into public.store_memberships(store_id,organization_id,user_id,role,status,created_by)
values
  ('d5300000-0000-4000-8000-000000000011','d5300000-0000-4000-8000-000000000010','d5300000-0000-4000-8000-000000000001','owner','active','d5300000-0000-4000-8000-000000000001'),
  ('d5300000-0000-4000-8000-000000000021','d5300000-0000-4000-8000-000000000020','d5300000-0000-4000-8000-000000000002','owner','active','d5300000-0000-4000-8000-000000000002');

set local role authenticated;
select set_config('request.jwt.claim.sub','d5300000-0000-4000-8000-000000000001',true);

select lives_ok(
  $$ select public.create_retailer_store_product(
    'd5300000-0000-4000-8000-000000000011',
    'My Local Flour',
    'Neighbour Mill',
    '1 kg',
    'kg',
    null,
    0,
    0,
    null
  ) $$,
  'store owner can add a product without a photo, barcode, MRP or Lokli review'
);

select is(
  (select count(*)::int from public.products
   where title='My Local Flour' and owner_store_id='d5300000-0000-4000-8000-000000000011' and image_path is null),
  1,
  'custom product is owned by the creating store and image remains optional'
);

select is(
  (select count(*)::int from public.product_skus ps join public.products p on p.id=ps.product_id
   where p.title='My Local Flour' and ps.status='active' and ps.sku_code like 'STORE-%'),
  1,
  'active SKU is generated automatically'
);

select lives_ok(
  $$ select public.create_retailer_store_product(
    'd5300000-0000-4000-8000-000000000011',
    'Category Linked Rice',
    'Local Mill',
    '5 kg',
    'kg',
    null,
    0,
    0,
    null,
    (select id from public.product_categories where id='d5300000-0000-4000-8000-000000000030' and is_active=true)
  ) $$,
  'category-aware product creation saves a retailer-owned item without a photo or approval'
);

select is(
  (select count(*)::int from public.products
   where title='Category Linked Rice'
     and owner_store_id='d5300000-0000-4000-8000-000000000011'
     and category_id is not null),
  1,
  'selected product category is permanently saved on the product'
);

-- Draft offers are intentionally private. Inspect their existence as the test owner,
-- then return to the authenticated role for the store-isolation assertions.
reset role;

select is(
  (select count(*)::int from public.store_product_offers o join public.product_skus ps on ps.id=o.sku_id join public.products p on p.id=ps.product_id
   where p.title='My Local Flour' and o.store_id='d5300000-0000-4000-8000-000000000011' and o.status='draft' and not o.available_for_sale),
  1,
  'new product starts as a private draft offer'
);

select is(
  (select count(*)::int from public.store_inventory i join public.product_skus ps on ps.id=i.sku_id join public.products p on p.id=ps.product_id
   where p.title='My Local Flour' and i.store_id='d5300000-0000-4000-8000-000000000011' and i.on_hand_quantity=0),
  1,
  'new product is immediately available in store inventory with zero stock'
);

set local role authenticated;
select set_config('request.jwt.claim.sub','d5300000-0000-4000-8000-000000000001',true);

select is(
  (select count(*)::int from public.products where title='My Local Flour' and owner_store_id='d5300000-0000-4000-8000-000000000011'),
  1,
  'creating store can read its own custom product'
);

select is(
  (select count(*)::int from public.search_lokli_master_catalogue('My Local Flour',100,0)),
  0,
  'retailer-owned product is not inserted into Lokli master catalogue search'
);

reset role;
select set_config('test.custom_product_sku_id',(select ps.id::text from public.product_skus ps join public.products p on p.id=ps.product_id where p.title='My Local Flour'),true);
set local role authenticated;
select set_config('request.jwt.claim.sub','d5300000-0000-4000-8000-000000000002',true);

select is(
  (select count(*)::int from public.products where title='My Local Flour'),
  0,
  'another retailer cannot read the custom product'
);

select is(
  (select count(*)::int from public.product_skus ps join public.products p on p.id=ps.product_id where p.title='My Local Flour'),
  0,
  'another retailer cannot read the custom SKU'
);

reset role;
select * from finish();
rollback;
