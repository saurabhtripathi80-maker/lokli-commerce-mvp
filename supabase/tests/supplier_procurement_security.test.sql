begin;

select plan(20);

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

select * from finish();
rollback;
