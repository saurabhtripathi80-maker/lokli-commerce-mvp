begin;

select plan(26);

-- Isolated role fixtures. The transaction is rolled back after assertions.
insert into auth.users
  (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
values
  ('d5200000-0000-4000-8000-000000000001','authenticated','authenticated','cashier-role@lokli.invalid','',now(),'{}'::jsonb,'{}'::jsonb),
  ('d5200000-0000-4000-8000-000000000002','authenticated','authenticated','stock-role@lokli.invalid','',now(),'{}'::jsonb,'{}'::jsonb),
  ('d5200000-0000-4000-8000-000000000003','authenticated','authenticated','manager-role@lokli.invalid','',now(),'{}'::jsonb,'{}'::jsonb),
  ('d5200000-0000-4000-8000-000000000004','authenticated','authenticated','viewer-role@lokli.invalid','',now(),'{}'::jsonb,'{}'::jsonb),
  ('d5200000-0000-4000-8000-000000000005','authenticated','authenticated','suspended-role@lokli.invalid','',now(),'{}'::jsonb,'{}'::jsonb);

insert into public.organizations (id,name,organization_type,status,created_by)
values ('d5200000-0000-4000-8000-000000000010','Role matrix test mart','retailer','active','d5200000-0000-4000-8000-000000000003');

insert into public.organization_memberships (organization_id,user_id,role,status)
values
  ('d5200000-0000-4000-8000-000000000010','d5200000-0000-4000-8000-000000000001','staff','active'),
  ('d5200000-0000-4000-8000-000000000010','d5200000-0000-4000-8000-000000000002','staff','active'),
  ('d5200000-0000-4000-8000-000000000010','d5200000-0000-4000-8000-000000000003','staff','active'),
  ('d5200000-0000-4000-8000-000000000010','d5200000-0000-4000-8000-000000000004','staff','active'),
  ('d5200000-0000-4000-8000-000000000010','d5200000-0000-4000-8000-000000000005','staff','active');

insert into public.stores (id,organization_id,name,status,created_by)
values ('d5200000-0000-4000-8000-000000000011','d5200000-0000-4000-8000-000000000010','Role matrix test store','active','d5200000-0000-4000-8000-000000000003');

insert into public.stores (id,organization_id,name,status,created_by) values ('d5200000-0000-4000-8000-000000000012','d5200000-0000-4000-8000-000000000010','Second branch without this staff member','active','d5200000-0000-4000-8000-000000000003');

insert into public.store_memberships (store_id,organization_id,user_id,role,status,created_by)
values
  ('d5200000-0000-4000-8000-000000000011','d5200000-0000-4000-8000-000000000010','d5200000-0000-4000-8000-000000000001','cashier','active','d5200000-0000-4000-8000-000000000003'),
  ('d5200000-0000-4000-8000-000000000011','d5200000-0000-4000-8000-000000000010','d5200000-0000-4000-8000-000000000002','stock_manager','active','d5200000-0000-4000-8000-000000000003'),
  ('d5200000-0000-4000-8000-000000000011','d5200000-0000-4000-8000-000000000010','d5200000-0000-4000-8000-000000000003','manager','active','d5200000-0000-4000-8000-000000000003'),
  ('d5200000-0000-4000-8000-000000000011','d5200000-0000-4000-8000-000000000010','d5200000-0000-4000-8000-000000000004','viewer','active','d5200000-0000-4000-8000-000000000003'),
  ('d5200000-0000-4000-8000-000000000011','d5200000-0000-4000-8000-000000000010','d5200000-0000-4000-8000-000000000005','cashier','suspended','d5200000-0000-4000-8000-000000000003');

set local role authenticated;

select set_config('request.jwt.claim.sub','d5200000-0000-4000-8000-000000000001',true);
select is(private.has_store_permission('d5200000-0000-4000-8000-000000000011','pos.sell'),true,'cashier can complete POS sales');
select is(private.has_store_permission('d5200000-0000-4000-8000-000000000011','inventory.read'),true,'cashier can read store inventory');
select is(private.has_store_permission('d5200000-0000-4000-8000-000000000011','orders.read'),true,'cashier can read store orders');
select is(private.has_store_permission('d5200000-0000-4000-8000-000000000011','inventory.adjust'),false,'cashier cannot adjust inventory');
select is(private.has_store_permission('d5200000-0000-4000-8000-000000000011','inventory.manage'),false,'cashier cannot manage inventory');
select is(private.has_store_permission('d5200000-0000-4000-8000-000000000011','khata.manage'),false,'cashier cannot manage Khata');

select set_config('request.jwt.claim.sub','d5200000-0000-4000-8000-000000000002',true);
select is(private.has_store_permission('d5200000-0000-4000-8000-000000000011','inventory.read'),true,'stock manager can read inventory');
select is(private.has_store_permission('d5200000-0000-4000-8000-000000000011','inventory.history.read'),true,'stock manager can read inventory history');
select is(private.has_store_permission('d5200000-0000-4000-8000-000000000011','inventory.adjust'),true,'stock manager can adjust inventory');
select is(private.has_store_permission('d5200000-0000-4000-8000-000000000011','inventory.manage'),true,'stock manager can manage inventory');
select is(private.has_store_permission('d5200000-0000-4000-8000-000000000011','offers.manage'),true,'stock manager can manage offers');
select is(private.has_store_permission('d5200000-0000-4000-8000-000000000011','pos.sell'),false,'stock manager cannot use POS without cashier role');

select set_config('request.jwt.claim.sub','d5200000-0000-4000-8000-000000000003',true);
select is(private.has_store_permission('d5200000-0000-4000-8000-000000000011','pos.sell'),true,'manager can use POS');
select is(private.has_store_permission('d5200000-0000-4000-8000-000000000011','inventory.adjust'),true,'manager can adjust inventory');
select is(private.has_store_permission('d5200000-0000-4000-8000-000000000011','inventory.manage'),true,'manager can manage inventory');
select is(private.has_store_permission('d5200000-0000-4000-8000-000000000011','khata.manage'),true,'manager can manage Khata');
select is(private.has_store_permission('d5200000-0000-4000-8000-000000000011','reports.read'),true,'manager can read store reports');
select is(private.has_store_permission('d5200000-0000-4000-8000-000000000011','team.manage'),true,'manager can manage store team');
select is(private.has_store_permission('d5200000-0000-4000-8000-000000000012','pos.sell'),false,'manager cannot use POS in another branch without a membership');
select is(private.has_store_permission('d5200000-0000-4000-8000-000000000012','inventory.read'),false,'manager cannot read another branch inventory without a membership');
select is(private.has_store_permission('d5200000-0000-4000-8000-000000000012','store.settings.manage'),false,'manager cannot change another branch settings without a membership');

select set_config('request.jwt.claim.sub','d5200000-0000-4000-8000-000000000004',true);
select is(private.has_store_permission('d5200000-0000-4000-8000-000000000011','inventory.read'),true,'viewer can read inventory');
select is(private.has_store_permission('d5200000-0000-4000-8000-000000000011','inventory.history.read'),false,'viewer cannot read inventory history');
select is(private.has_store_permission('d5200000-0000-4000-8000-000000000011','orders.read'),false,'viewer cannot read customer orders');
select is(private.has_store_permission('d5200000-0000-4000-8000-000000000011','pos.sell'),false,'viewer cannot use POS');

select set_config('request.jwt.claim.sub','d5200000-0000-4000-8000-000000000005',true);
select is(private.has_store_permission('d5200000-0000-4000-8000-000000000011','pos.sell'),false,'suspended store membership grants no POS permission');

reset role;
select * from finish();
rollback;
