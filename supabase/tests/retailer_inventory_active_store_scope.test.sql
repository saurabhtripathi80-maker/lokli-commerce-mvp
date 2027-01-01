begin;

select plan(10);

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('e6200000-0000-4000-8000-000000000001','authenticated','authenticated','draft-inventory-owner@lokli.invalid','',now(),'{}'::jsonb,'{}'::jsonb,now(),now()),
  ('e6200000-0000-4000-8000-000000000002','authenticated','authenticated','active-inventory-owner@lokli.invalid','',now(),'{}'::jsonb,'{}'::jsonb,now(),now());

insert into public.organizations (id,name,organization_type,status,created_by)
values
  ('e6200000-0000-4000-8000-000000000011','Draft inventory org','retailer','active','e6200000-0000-4000-8000-000000000001'),
  ('e6200000-0000-4000-8000-000000000012','Active inventory org','retailer','active','e6200000-0000-4000-8000-000000000002');

insert into public.organization_memberships (organization_id,user_id,role,status)
values
  ('e6200000-0000-4000-8000-000000000011','e6200000-0000-4000-8000-000000000001','owner','active'),
  ('e6200000-0000-4000-8000-000000000012','e6200000-0000-4000-8000-000000000002','owner','active');

insert into public.stores (id,organization_id,name,status,created_by)
values
  ('e6200000-0000-4000-8000-000000000021','e6200000-0000-4000-8000-000000000011','Draft inventory store','active','e6200000-0000-4000-8000-000000000001'),
  ('e6200000-0000-4000-8000-000000000022','e6200000-0000-4000-8000-000000000012','Active inventory store','active','e6200000-0000-4000-8000-000000000002');

insert into public.store_memberships (store_id,organization_id,user_id,role,status,created_by)
values
  ('e6200000-0000-4000-8000-000000000021','e6200000-0000-4000-8000-000000000011','e6200000-0000-4000-8000-000000000001','owner','active','e6200000-0000-4000-8000-000000000001'),
  ('e6200000-0000-4000-8000-000000000022','e6200000-0000-4000-8000-000000000012','e6200000-0000-4000-8000-000000000002','owner','active','e6200000-0000-4000-8000-000000000002');

insert into public.products (id,title,status,owner_store_id)
values
  ('e6200000-0000-4000-8000-000000000031','Draft store product','active','e6200000-0000-4000-8000-000000000021'),
  ('e6200000-0000-4000-8000-000000000032','Active store product','active','e6200000-0000-4000-8000-000000000022');

insert into public.product_skus (id,product_id,sku_code,status)
values
  ('e6200000-0000-4000-8000-000000000041','e6200000-0000-4000-8000-000000000031','DRAFT-INV-SKU','active'),
  ('e6200000-0000-4000-8000-000000000042','e6200000-0000-4000-8000-000000000032','ACTIVE-INV-SKU','active'),
  ('e6200000-0000-4000-8000-000000000043','e6200000-0000-4000-8000-000000000031','DRAFT-INV-POSITIVE-SKU','active');

insert into public.store_inventory (store_id,sku_id,on_hand_quantity,reserved_quantity,reorder_level)
values
  ('e6200000-0000-4000-8000-000000000021','e6200000-0000-4000-8000-000000000041',0,0,0),
  ('e6200000-0000-4000-8000-000000000022','e6200000-0000-4000-8000-000000000042',5,0,0);

select lives_ok(
  $$ insert into public.store_inventory (store_id,sku_id,on_hand_quantity,reserved_quantity,reorder_level)
     values ('e6200000-0000-4000-8000-000000000021','e6200000-0000-4000-8000-000000000043',5,0,0) $$,
  'new retailer store can create positive stock immediately without a manual activation step'
);

select ok(
  position('o.status = ''active''' in pg_get_functiondef('private.has_store_permission(uuid,text)'::regprocedure)) > 0,
  'store permission helper blocks suspended organizations'
);
select ok(
  position('s.status = ''active''' in pg_get_functiondef('private.has_store_permission(uuid,text)'::regprocedure)) > 0,
  'store permission helper blocks suspended stores'
);

select ok(
  position('This retailer-created product belongs to another store' in pg_get_functiondef('private.enforce_store_owned_sku_scope()'::regprocedure)) > 0
  and position('v_org_status' in pg_get_functiondef('private.enforce_store_owned_sku_scope()'::regprocedure)) > 0
  and position('v_store_status' in pg_get_functiondef('private.enforce_store_owned_sku_scope()'::regprocedure)) > 0,
  'inventory trigger preserves cross-store SKU ownership and active-store operational guard'
);

set local role authenticated;
select set_config('request.jwt.claim.sub','e6200000-0000-4000-8000-000000000001',true);

select is(
  private.has_store_permission('e6200000-0000-4000-8000-000000000021','inventory.read'),
  true,
  'new retailer owner receives operational inventory permissions immediately'
);

select ok(
  exists (
    select 1
    from pg_trigger
    where tgrelid = 'public.store_inventory'::regclass
      and tgname = 'store_inventory_owned_sku_scope'
      and pg_get_triggerdef(oid) like '%on_hand_quantity%'
      and pg_get_triggerdef(oid) like '%reserved_quantity%'
  ),
  'quantity-only inventory balance updates fire the cross-store ownership guard'
);

-- Bypass table RLS only for this assertion so the BEFORE trigger itself
-- is exercised. The JWT subject remains the new retailer store owner.
set local role service_role;
select lives_ok(
  $test$ update public.store_inventory
     set on_hand_quantity = 6
     where store_id = 'e6200000-0000-4000-8000-000000000021'
       and sku_id = 'e6200000-0000-4000-8000-000000000041' $test$,
  'new retailer store owner can increase stock immediately'
);

update public.organizations set status='suspended' where id='e6200000-0000-4000-8000-000000000011';
update public.stores set status='suspended' where id='e6200000-0000-4000-8000-000000000021';
reset role;
set local role authenticated;
select is(
  private.has_store_permission('e6200000-0000-4000-8000-000000000021','inventory.read'),
  false,
  'suspended retailer organization and store remain blocked'
);

select set_config('request.jwt.claim.sub','e6200000-0000-4000-8000-000000000002',true);
select is(
  private.has_store_permission('e6200000-0000-4000-8000-000000000022','inventory.adjust'),
  true,
  'active store owner retains operational inventory permissions'
);

select lives_ok(
  $$ select public.record_lokli_inventory_movement(
    'e6200000-0000-4000-8000-000000000022',
    'e6200000-0000-4000-8000-000000000042',
    'reservation', 1, 'test', null, 'active store guard regression'
  ) $$,
  'active store owner can still record a valid inventory movement'
);

reset role;
select * from finish();
rollback;
