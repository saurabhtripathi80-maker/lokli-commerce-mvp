begin;
select plan(18);
insert into auth.users (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
values
 ('00000000-0000-0000-0000-000000000701','authenticated','authenticated','delivery-otp-customer@example.test','',now(),'{}'::jsonb,'{}'::jsonb),
 ('00000000-0000-0000-0000-000000000702','authenticated','authenticated','delivery-otp-manager@example.test','',now(),'{}'::jsonb,'{}'::jsonb)
on conflict (id) do nothing;
insert into auth.users (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
values ('00000000-0000-0000-0000-000000000703','authenticated','authenticated','delivery-otp-outsider@example.test','',now(),'{}'::jsonb,'{}'::jsonb)
on conflict (id) do nothing;
insert into auth.users (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
values ('00000000-0000-0000-0000-000000000704','authenticated','authenticated','delivery-otp-assignee@example.test','',now(),'{}'::jsonb,'{}'::jsonb)
on conflict (id) do nothing;
insert into public.organizations (id,name,organization_type,status,created_by)
values ('00000000-0000-0000-0000-000000000711','Delivery OTP Test Mart','retailer','active','00000000-0000-0000-0000-000000000702')
on conflict (id) do nothing;
insert into public.stores (id,organization_id,name,city,state,status,created_by)
values ('00000000-0000-0000-0000-000000000712','00000000-0000-0000-0000-000000000711','Delivery OTP Test Store','Gorakhpur','Uttar Pradesh','active','00000000-0000-0000-0000-000000000702')
on conflict (id) do nothing;
insert into public.organization_memberships (organization_id,user_id,role,status,invited_by)
values ('00000000-0000-0000-0000-000000000711','00000000-0000-0000-0000-000000000702','owner','active','00000000-0000-0000-0000-000000000702')
on conflict (organization_id,user_id) do update set role='owner',status='active';
insert into public.organization_memberships (organization_id,user_id,role,status,invited_by)
values ('00000000-0000-0000-0000-000000000711','00000000-0000-0000-0000-000000000704','staff','active','00000000-0000-0000-0000-000000000702')
on conflict (organization_id,user_id) do update set role='staff',status='active';
insert into public.store_memberships (store_id,organization_id,user_id,role,status,created_by)
values ('00000000-0000-0000-0000-000000000712','00000000-0000-0000-0000-000000000711','00000000-0000-0000-0000-000000000702','owner','active','00000000-0000-0000-0000-000000000702')
on conflict (store_id,user_id) do update set role='owner',status='active';
insert into public.store_memberships (store_id,organization_id,user_id,role,status,created_by)
values ('00000000-0000-0000-0000-000000000712','00000000-0000-0000-0000-000000000711','00000000-0000-0000-0000-000000000704','cashier','active','00000000-0000-0000-0000-000000000702')
on conflict (store_id,user_id) do update set role='cashier',status='active';
insert into public.checkout_groups (id,customer_id,checkout_number,status,payment_status,item_subtotal_paise,grand_total_paise)
values
 ('00000000-0000-0000-0000-000000000721','00000000-0000-0000-0000-000000000701','OTP-CHECKOUT-LEGACY','completed','cod_due',1000,1000),
 ('00000000-0000-0000-0000-000000000722','00000000-0000-0000-0000-000000000701','OTP-CHECKOUT-BATCH','completed','cod_due',1000,1000)
on conflict (id) do nothing;
insert into public.store_orders (id,checkout_group_id,store_id,organization_id,customer_id,delivery_assignee_user_id,order_number,status,payment_status,billing_status,grand_total_paise,delivery_address_snapshot)
values
 ('00000000-0000-0000-0000-000000000731','00000000-0000-0000-0000-000000000721','00000000-0000-0000-0000-000000000712','00000000-0000-0000-0000-000000000711','00000000-0000-0000-0000-000000000701','00000000-0000-0000-0000-000000000702','OTP-ORDER-LEGACY','out_for_delivery','cod_due','billed',1000,'{"recipient_name":"Test Customer"}'::jsonb),
 ('00000000-0000-0000-0000-000000000732','00000000-0000-0000-0000-000000000722','00000000-0000-0000-0000-000000000712','00000000-0000-0000-0000-000000000711','00000000-0000-0000-0000-000000000701','00000000-0000-0000-0000-000000000702','OTP-ORDER-BATCH','out_for_delivery','cod_due','billed',1000,'{"recipient_name":"Test Customer"}'::jsonb)
on conflict (id) do nothing;
insert into public.store_order_items (id,store_order_id,store_id,product_title_snapshot,sku_code_snapshot,quantity_unit_snapshot,quantity,unit_price_paise,line_total_paise,accepted_quantity,unavailable_quantity,reserved_quantity,fulfilment_status,billed_quantity)
values
 ('00000000-0000-0000-0000-000000000741','00000000-0000-0000-0000-000000000731','00000000-0000-0000-0000-000000000712','Test Rice','OTP-RICE-1','kg',1,1000,1000,1,0,1,'fulfilled',1),
 ('00000000-0000-0000-0000-000000000742','00000000-0000-0000-0000-000000000732','00000000-0000-0000-0000-000000000712','Test Rice','OTP-RICE-2','kg',1,1000,1000,1,0,1,'fulfilled',1)
on conflict (id) do nothing;
insert into public.store_order_delivery_verifications (id,store_order_id,store_id,customer_id,otp_salt,otp_hash,otp_expires_at)
values ('00000000-0000-0000-0000-000000000751','00000000-0000-0000-0000-000000000731','00000000-0000-0000-0000-000000000712','00000000-0000-0000-0000-000000000701',decode(repeat('11',16),'hex'),decode(repeat('22',32),'hex'),now()+interval '30 minutes')
on conflict (id) do nothing;
insert into public.store_order_delivery_batches (id,store_order_id,store_id,batch_number,status,created_by,dispatched_at,delivered_at)
values ('00000000-0000-0000-0000-000000000761','00000000-0000-0000-0000-000000000732','00000000-0000-0000-0000-000000000712',1,'delivered','00000000-0000-0000-0000-000000000702',now(),now())
on conflict (id) do nothing;
update public.store_order_delivery_batches set delivery_assignee_user_id='00000000-0000-0000-0000-000000000704'
where id='00000000-0000-0000-0000-000000000761';
insert into public.store_order_delivery_batch_items (id,batch_id,store_order_id,store_id,store_order_item_id,quantity,delivered_quantity,status)
values ('00000000-0000-0000-0000-000000000771','00000000-0000-0000-0000-000000000761','00000000-0000-0000-0000-000000000732','00000000-0000-0000-0000-000000000712','00000000-0000-0000-0000-000000000742',1,1,'delivered')
on conflict (id) do nothing;
insert into public.store_order_delivery_batch_verifications (id,batch_id,store_order_id,store_id,customer_id,otp_salt,otp_hash,otp_expires_at)
values ('00000000-0000-0000-0000-000000000781','00000000-0000-0000-0000-000000000761','00000000-0000-0000-0000-000000000732','00000000-0000-0000-0000-000000000712','00000000-0000-0000-0000-000000000701',decode(repeat('33',16),'hex'),decode(repeat('44',32),'hex'),now()+interval '30 minutes')
on conflict (id) do nothing;

select lives_ok(
 $$insert into public.user_notifications
   (recipient_user_id,notification_type,store_id,store_order_id,title,body,target_path)
   select '00000000-0000-0000-0000-000000000701'::uuid, event_type,
          '00000000-0000-0000-0000-000000000712'::uuid,
          '00000000-0000-0000-0000-000000000731'::uuid,
          'Notification test', 'Notification test body', '/customer/orders'
   from unnest(array[
     'store_new_order','order_status_update','order_accepted','order_preparing',
     'order_ready','order_out_for_delivery','order_delivered','order_cancelled',
     'order_rejected','substitution_proposed','substitution_accepted','substitution_rejected'
   ]::text[]) as event_type$$,
 'all supported order and substitution notification types satisfy the database constraint'
);

select throws_ok(
 $$insert into public.user_notifications
   (recipient_user_id,notification_type,store_id,store_order_id,title,body,target_path)
   values ('00000000-0000-0000-0000-000000000701',
     'unsupported_notification_event',
     '00000000-0000-0000-0000-000000000712',
     '00000000-0000-0000-0000-000000000731',
     'Invalid notification','Invalid event','/customer/orders')$$,
 '23514', null,
 'unknown notification types remain rejected by the database constraint'
);

select ok(
  not has_table_privilege('authenticated','public.store_order_delivery_batches','SELECT')
  and not has_table_privilege('authenticated','public.store_order_delivery_batch_items','SELECT')
  and not has_table_privilege('authenticated','public.store_order_delivery_batch_verifications','SELECT')
  and not has_table_privilege('authenticated','public.store_order_delivery_verifications','SELECT'),
  'delivery batch and OTP internals are not directly readable by authenticated clients'
);

set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000703',true);
select is(
  (select count(*) from public.store_orders where id='00000000-0000-0000-0000-000000000731'),
  0::bigint,
  'RLS hides another customer and store order from an unrelated user'
);
select throws_ok(
 $$$select public.get_lokli_order_delivery_batches('00000000-0000-0000-0000-000000000732')$$,
 '42501','Delivery batch access denied',
 'delivery batch read RPC denies unrelated users'
);
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000704',true);
select lives_ok(
 $$$select public.get_lokli_order_delivery_batches('00000000-0000-0000-0000-000000000732')$$,
 'current active non-viewer assignee can read the assigned delivery batch'
);
reset role;
update public.store_memberships set status='suspended'
where store_id='00000000-0000-0000-0000-000000000712'
  and user_id='00000000-0000-0000-0000-000000000704';
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000704',true);
select throws_ok(
 $$select public.get_lokli_order_delivery_batches('00000000-0000-0000-0000-000000000732')$$,
 '42501','Delivery batch access denied',
 'suspended former assignee cannot read historical delivery batch details'
);
reset role;
update public.store_memberships set status='active'
where store_id='00000000-0000-0000-0000-000000000712'
  and user_id='00000000-0000-0000-0000-000000000704';
update public.organizations set status='suspended'
where id='00000000-0000-0000-0000-000000000711';
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000704',true);
select throws_ok(
 $$select public.get_lokli_order_delivery_batches('00000000-0000-0000-0000-000000000732')$$,
 '42501','Delivery batch access denied',
 'assignee cannot read delivery batch while retailer organization is suspended'
);
reset role;
update public.organizations set status='active'
where id='00000000-0000-0000-0000-000000000711';
update public.stores set status='suspended'
where id='00000000-0000-0000-0000-000000000712';
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000704',true);
select throws_ok(
 $$select public.get_lokli_order_delivery_batches('00000000-0000-0000-0000-000000000732')$$,
 '42501','Delivery batch access denied',
 'assignee cannot read delivery batch while store is suspended'
);
reset role;
update public.stores set status='active'
where id='00000000-0000-0000-0000-000000000712';
select throws_ok(
 $$select public.get_lokli_customer_delivery_batches('00000000-0000-0000-0000-000000000732')$$,
 'P0002','Store order not found',
 'customer delivery batch RPC only returns the authenticated customer orders'
);
select throws_ok(
 $$select public.complete_lokli_delivery_verified('00000000-0000-0000-0000-000000000731','123456')$$,
 '42501','Only the assigned active delivery member or store manager can complete this delivery',
 'an unrelated authenticated user cannot complete delivery by guessing an order id'
);
reset role;

select throws_ok(
 $$update public.store_orders set status='delivered',delivered_at=now() where id='00000000-0000-0000-0000-000000000731'$$,
 '23514','Customer OTP verification is required before delivery completion',
 'legacy delivery cannot complete without verified customer OTP'
);
update public.store_order_items set fulfilment_status='billed'
where id='00000000-0000-0000-0000-000000000741';
update public.store_order_delivery_verifications
set otp_hash=extensions.digest(otp_salt||pg_catalog.convert_to('123456','UTF8'),'sha256'),
    otp_expires_at=now()+interval '30 minutes',otp_attempt_count=0
where store_order_id='00000000-0000-0000-0000-000000000731';
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000702',true);
select lives_ok(
 $$select public.complete_lokli_delivery_verified('00000000-0000-0000-0000-000000000731','123456')$$,
 'legacy delivery RPC completes after customer OTP verification'
);
select is((select status from public.store_orders where id='00000000-0000-0000-0000-000000000731'),'delivered',
 'legacy order status is delivered after verified completion');
select is((select fulfilment_status from public.store_order_items where id='00000000-0000-0000-0000-000000000741'),'fulfilled',
 'legacy accepted order line is fulfilled before completion');

select throws_ok(
 $$update public.store_orders set status='delivered',delivered_at=now() where id='00000000-0000-0000-0000-000000000732'$$,
 '23514','Customer OTP verification is required for every delivered batch',
 'batch delivery cannot complete without verified batch OTP'
);
update public.store_order_delivery_batch_verifications set verified_at=now(),verified_by='00000000-0000-0000-0000-000000000702'
where batch_id='00000000-0000-0000-0000-000000000761';
select lives_ok(
 $$update public.store_orders set status='delivered',delivered_at=now() where id='00000000-0000-0000-0000-000000000732'$$,
 'batch delivery completes after customer OTP verification'
);
select is((select status from public.store_orders where id='00000000-0000-0000-0000-000000000732'),'delivered',
 'batch order status is delivered after verified completion');

select * from finish();
rollback;
