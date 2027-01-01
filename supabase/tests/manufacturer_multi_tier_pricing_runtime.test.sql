begin;
select plan(8);

-- All fixtures are transaction-scoped and rolled back. This runtime test
-- exercises the Admin price-list RPC, retailer lookup, and PO enforcement.
insert into auth.users (
 id,aud,role,email,encrypted_password,email_confirmed_at,
 raw_app_meta_data,raw_user_meta_data,created_at,updated_at
) values (
 'c5200000-0000-4000-8000-000000000001',
 'authenticated','authenticated','manufacturer-tier-runtime@lokli.invalid','',now(),
 '{}'::jsonb,'{}'::jsonb,now(),now()
);

insert into public.organizations(id,name,organization_type,status,created_by)
values
 ('c5200000-0000-4000-8000-000000000002','Tier Runtime Manufacturer','supplier','active','c5200000-0000-4000-8000-000000000001'),
 ('c5200000-0000-4000-8000-000000000003','Tier Runtime Retailer','retailer','active','c5200000-0000-4000-8000-000000000001');

insert into public.organization_memberships(organization_id,user_id,role,status)
values
 ('c5200000-0000-4000-8000-000000000002','c5200000-0000-4000-8000-000000000001','owner','active'),
 ('c5200000-0000-4000-8000-000000000003','c5200000-0000-4000-8000-000000000001','owner','active');

insert into private.company_admin_grants(user_id,staff_role,permissions,grant_status,granted_by,grant_reason)
values ('c5200000-0000-4000-8000-000000000001','super_admin',array['platform.manage','platform.read']::text[],'active','c5200000-0000-4000-8000-000000000001','Runtime test fixture');

insert into private.manufacturer_profiles(organization_id,brand_name,onboarding_status,created_by,updated_by)
values ('c5200000-0000-4000-8000-000000000002','Tier Runtime Brand','approved','c5200000-0000-4000-8000-000000000001','c5200000-0000-4000-8000-000000000001');

insert into public.products(id,title,brand_name,status)
values ('c5200000-0000-4000-8000-000000000004','Tier Runtime Product','Tier Runtime Brand','active');

insert into public.product_skus(id,product_id,sku_code,status)
values ('c5200000-0000-4000-8000-000000000005','c5200000-0000-4000-8000-000000000004','TIER-RUNTIME-SKU','active');

insert into public.manufacturer_product_listings(
 id,manufacturer_organization_id,product_id,sku_id,wholesale_price_paise,minimum_order_quantity,availability_status,created_by
) values (
 'c5200000-0000-4000-8000-000000000006','c5200000-0000-4000-8000-000000000002',
 'c5200000-0000-4000-8000-000000000004','c5200000-0000-4000-8000-000000000005',1100,1,'active',
 'c5200000-0000-4000-8000-000000000001'
);

insert into public.retailer_assortments(retailer_organization_id,sku_id,status)
values ('c5200000-0000-4000-8000-000000000003','c5200000-0000-4000-8000-000000000005','active');

insert into public.stores(id,organization_id,name,status,created_by)
values ('c5200000-0000-4000-8000-000000000007','c5200000-0000-4000-8000-000000000003','Tier Runtime Store','active','c5200000-0000-4000-8000-000000000001');

insert into public.store_memberships(store_id,organization_id,user_id,role,status,created_by)
values ('c5200000-0000-4000-8000-000000000007','c5200000-0000-4000-8000-000000000003','c5200000-0000-4000-8000-000000000001','owner','active','c5200000-0000-4000-8000-000000000001');

set local role authenticated;
select set_config('request.jwt.claim.sub','c5200000-0000-4000-8000-000000000001',true);
select set_config(
 'test.manufacturer_price_list_id',
 public.create_lokli_company_admin_manufacturer_price_list_tiers(
  'c5200000-0000-4000-8000-000000000002',
  'Tier Runtime Price List',now()-interval '1 day',now()+interval '30 days',
  jsonb_build_array(
   jsonb_build_object('sku_id','c5200000-0000-4000-8000-000000000005','minimum_quantity',1,'unit_price_paise',1000,'discount_percent',0),
   jsonb_build_object('sku_id','c5200000-0000-4000-8000-000000000005','minimum_quantity',10,'unit_price_paise',900,'discount_percent',10),
   jsonb_build_object('sku_id','c5200000-0000-4000-8000-000000000005','retailer_organization_id','c5200000-0000-4000-8000-000000000003','minimum_quantity',20,'unit_price_paise',700,'discount_percent',30)
  )
 )::text,true
);

reset role;
select is(
 (select count(*)::int from private.manufacturer_price_list_items where price_list_id=current_setting('test.manufacturer_price_list_id')::uuid),
 3,
 'Admin RPC resolves SKU UUID to manufacturer listing and stores all quantity tiers'
);
set local role authenticated;

select is(
 (select (tier->>'unit_price_paise')::bigint
  from public.get_lokli_retailer_manufacturer_assortment_pricing_v2('c5200000-0000-4000-8000-000000000007') p,
  lateral jsonb_array_elements(p.price_tiers) tier
  where p.sku_id='c5200000-0000-4000-8000-000000000005'
   and (tier->>'retailer_specific')::boolean=false
   and (tier->>'minimum_quantity')::numeric=1),
 1000::bigint,
 'Retailer pricing lookup exposes the base quantity tier'
);

select is(
 (select (tier->>'unit_price_paise')::bigint
  from public.get_lokli_retailer_manufacturer_assortment_pricing_v2('c5200000-0000-4000-8000-000000000007') p,
  lateral jsonb_array_elements(p.price_tiers) tier
  where p.sku_id='c5200000-0000-4000-8000-000000000005'
   and (tier->>'retailer_specific')::boolean=true
   and (tier->>'minimum_quantity')::numeric=20),
 700::bigint,
 'Retailer pricing lookup includes the retailer-specific higher-volume tier'
);

select lives_ok(
 $$select public.create_lokli_manual_purchase_order(
  'c5200000-0000-4000-8000-000000000007','c5200000-0000-4000-8000-000000000002',current_date+1,
  '[{"sku_id":"c5200000-0000-4000-8000-000000000005","quantity":12,"unit_price_paise":900}]'::jsonb,
  'General quantity tier runtime test','c5200000-0000-4000-8000-000000000011'
 )$$,
 'PO quantity 12 accepts the general tier price when retailer tier starts at 20'
);

select lives_ok(
 $$select public.create_lokli_manual_purchase_order(
  'c5200000-0000-4000-8000-000000000007','c5200000-0000-4000-8000-000000000002',current_date+1,
  '[{"sku_id":"c5200000-0000-4000-8000-000000000005","quantity":25,"unit_price_paise":700}]'::jsonb,
  'Retailer quantity tier runtime test','c5200000-0000-4000-8000-000000000012'
 )$$,
 'PO quantity 25 applies the retailer-specific tier price'
);

select throws_ok(
 $$select public.create_lokli_manual_purchase_order(
  'c5200000-0000-4000-8000-000000000007','c5200000-0000-4000-8000-000000000002',current_date+1,
  '[{"sku_id":"c5200000-0000-4000-8000-000000000005","quantity":12,"unit_price_paise":700}]'::jsonb,
  'Wrong price must fail','c5200000-0000-4000-8000-000000000013'
 )$$,
 '22023',null,
 'PO rejects a price that does not match the applicable quantity tier'
);

select is(
 (select count(*)::int from public.purchase_orders where idempotency_key in ('c5200000-0000-4000-8000-000000000011','c5200000-0000-4000-8000-000000000012','c5200000-0000-4000-8000-000000000013')),
 2,
 'Rejected price does not leave a purchase order record'
);

select ok(
 (select sum(ordered_quantity*unit_price_paise)::bigint from public.purchase_order_items poi join public.purchase_orders po on po.id=poi.purchase_order_id where po.idempotency_key='c5200000-0000-4000-8000-000000000012')=17500,
 'Retailer-specific tier rate is persisted into the purchase order line'
);

reset role;
select * from finish();
rollback;
