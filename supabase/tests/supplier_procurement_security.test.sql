begin;

select plan(25);

select has_table('public', 'profiles', 'identity profiles table exists');
select ok(
  exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace where n.nspname = 'public' and t.typname = 'app_role'),
  'app_role enum exists'
);
select ok(
  exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace where n.nspname = 'public' and t.typname = 'account_status'),
  'account_status enum exists'
);

select has_table('public', 'purchase_orders', 'purchase orders table exists');
select has_table('public', 'purchase_order_items', 'purchase order items table exists');
select has_table('public', 'purchase_order_dispatches', 'purchase dispatches table exists');
select has_table('public', 'purchase_order_dispatch_items', 'purchase dispatch items table exists');
select has_table('public', 'purchase_goods_receipts', 'goods receipts table exists');
select has_table('public', 'purchase_goods_receipt_items', 'goods receipt items table exists');
select has_table('public', 'purchase_supplier_invoices', 'supplier invoices table exists');
select has_table('public', 'purchase_supplier_invoice_payments', 'supplier invoice payments table exists');

select ok(
  coalesce((select c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname = 'purchase_orders'), false),
  'RLS is enabled on purchase orders'
);
select ok(
  coalesce((select c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname = 'purchase_order_dispatches'), false),
  'RLS is enabled on purchase dispatches'
);
select ok(
  coalesce((select c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname = 'purchase_goods_receipts'), false),
  'RLS is enabled on goods receipts'
);
select ok(
  coalesce((select c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname = 'purchase_supplier_invoices'), false),
  'RLS is enabled on supplier invoices'
);
select ok(
  coalesce((select c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname = 'purchase_supplier_invoice_payments'), false),
  'RLS is enabled on supplier invoice payments'
);

select ok(not has_table_privilege('anon', 'public.purchase_orders', 'TRUNCATE'), 'anon cannot TRUNCATE purchase orders');
select ok(not has_table_privilege('authenticated', 'public.purchase_orders', 'TRUNCATE'), 'authenticated cannot TRUNCATE purchase orders');
select ok(not has_table_privilege('anon', 'public.purchase_goods_receipts', 'TRUNCATE'), 'anon cannot TRUNCATE goods receipts');
select ok(not has_table_privilege('authenticated', 'public.purchase_goods_receipts', 'TRUNCATE'), 'authenticated cannot TRUNCATE goods receipts');


-- Two-tenant fixture: two unrelated supplier/retailer pairs and one outsider.
insert into auth.users (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
values
 ('00000000-0000-0000-0000-000000000101','authenticated','authenticated','lokli-rls-retailer-a@example.test','',now(),'{}'::jsonb,'{}'::jsonb),
 ('00000000-0000-0000-0000-000000000102','authenticated','authenticated','lokli-rls-supplier-a@example.test','',now(),'{}'::jsonb,'{}'::jsonb),
 ('00000000-0000-0000-0000-000000000103','authenticated','authenticated','lokli-rls-outsider@example.test','',now(),'{}'::jsonb,'{}'::jsonb)
on conflict (id) do nothing;

insert into public.organizations (id,name,organization_type,status,created_by)
values
 ('00000000-0000-0000-0000-000000000201','RLS Retailer A','retailer','active','00000000-0000-0000-0000-000000000101'),
 ('00000000-0000-0000-0000-000000000202','RLS Supplier A','supplier','active','00000000-0000-0000-0000-000000000102'),
 ('00000000-0000-0000-0000-000000000203','RLS Retailer B','retailer','active','00000000-0000-0000-0000-000000000103'),
 ('00000000-0000-0000-0000-000000000204','RLS Supplier B','supplier','active','00000000-0000-0000-0000-000000000103')
on conflict (id) do nothing;

insert into public.organization_memberships (organization_id,user_id,role,status)
values
 ('00000000-0000-0000-0000-000000000201','00000000-0000-0000-0000-000000000101','owner','active'),
 ('00000000-0000-0000-0000-000000000202','00000000-0000-0000-0000-000000000102','owner','active')
on conflict (organization_id,user_id) do nothing;

insert into public.supplier_group_buy_campaigns (id,supplier_organization_id,title,supplier_name,starts_at,ends_at,status,created_by)
values
 ('00000000-0000-0000-0000-000000000301','00000000-0000-0000-0000-000000000202','RLS campaign A','RLS Supplier A',now(),now()+interval '1 day','draft','00000000-0000-0000-0000-000000000102'),
 ('00000000-0000-0000-0000-000000000302','00000000-0000-0000-0000-000000000204','RLS campaign B','RLS Supplier B',now(),now()+interval '1 day','draft','00000000-0000-0000-0000-000000000103')
on conflict (id) do nothing;

insert into public.supplier_group_buy_bookings (id,campaign_id,retailer_organization_id,booked_by)
values
 ('00000000-0000-0000-0000-000000000401','00000000-0000-0000-0000-000000000301','00000000-0000-0000-0000-000000000201','00000000-0000-0000-0000-000000000101'),
 ('00000000-0000-0000-0000-000000000402','00000000-0000-0000-0000-000000000302','00000000-0000-0000-0000-000000000203','00000000-0000-0000-0000-000000000103')
on conflict (id) do nothing;

insert into public.purchase_orders (id,po_number,booking_id,campaign_id,supplier_organization_id,buyer_organization_id,supplier_name_snapshot,buyer_name_snapshot)
values
 ('00000000-0000-0000-0000-000000000501','RLS-PO-A','00000000-0000-0000-0000-000000000401','00000000-0000-0000-0000-000000000301','00000000-0000-0000-0000-000000000202','00000000-0000-0000-0000-000000000201','RLS Supplier A','RLS Retailer A'),
 ('00000000-0000-0000-0000-000000000502','RLS-PO-B','00000000-0000-0000-0000-000000000402','00000000-0000-0000-0000-000000000302','00000000-0000-0000-0000-000000000204','00000000-0000-0000-0000-000000000203','RLS Supplier B','RLS Retailer B')
on conflict (id) do nothing;

set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000101',true);
select is((select count(*)::int from public.purchase_orders),1,'retailer A sees only its own purchase order');
select is((select count(*)::int from public.purchase_orders where id='00000000-0000-0000-0000-000000000502'),0,'retailer A cannot read retailer B purchase order');
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000102',true);
select is((select count(*)::int from public.purchase_orders),1,'supplier A sees only its own purchase order');
select is((select count(*)::int from public.purchase_orders where id='00000000-0000-0000-0000-000000000502'),0,'supplier A cannot read supplier B purchase order');
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000103',true);
select is((select count(*)::int from public.purchase_orders),0,'unrelated user cannot read either tenant purchase order');
reset role;

select * from finish();
rollback;
