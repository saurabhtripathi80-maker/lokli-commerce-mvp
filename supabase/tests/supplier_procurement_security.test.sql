begin;

select plan(74);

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
select has_table('public', 'purchase_supplier_invoice_payment_reversals', 'supplier payment reversal ledger table exists');
select has_table('public', 'purchase_supplier_statement_reconciliations', 'supplier statement reconciliation runs table exists');
select has_table('public', 'purchase_supplier_statement_reconciliation_lines', 'supplier statement reconciliation lines table exists');
select ok(
 position('private.has_org_role' in pg_get_functiondef('private.create_lokli_supplier_statement_reconciliation(uuid,uuid,date,date,text,jsonb)'::regprocedure))>0
 and position('invoice_total' in pg_get_functiondef('private.create_lokli_supplier_statement_reconciliation(uuid,uuid,date,date,text,jsonb)'::regprocedure))>0
 and position('invoice_missing' in pg_get_functiondef('private.create_lokli_supplier_statement_reconciliation(uuid,uuid,date,date,text,jsonb)'::regprocedure))>0,
 'supplier statement reconciliation is owner/admin-gated and classifies invoice and amount mismatches'
);
select ok(
 position('update public.purchase_supplier_invoices' in pg_get_functiondef('private.create_lokli_supplier_statement_reconciliation(uuid,uuid,date,date,text,jsonb)'::regprocedure))=0,
 'supplier statement reconciliation records differences without silently changing invoice balances'
);
select ok(
 not has_table_privilege('authenticated','public.purchase_supplier_statement_reconciliations','INSERT')
 and not has_table_privilege('authenticated','public.purchase_supplier_statement_reconciliation_lines','INSERT')
 and not has_table_privilege('authenticated','public.purchase_supplier_statement_reconciliation_lines','UPDATE')
 and not has_table_privilege('authenticated','public.purchase_supplier_statement_reconciliation_lines','DELETE'),
 'statement reconciliation records are read-only to clients and can only be created through the scoped RPC'
);
select ok(
 has_function_privilege('authenticated','public.create_lokli_supplier_statement_reconciliation(uuid,uuid,date,date,text,jsonb)','EXECUTE'),
 'authenticated users can submit statement reconciliation through the guarded RPC'
);


select ok(
 position('private.has_org_role' in pg_get_functiondef('private.record_lokli_supplier_invoice_payment_reversal(uuid,bigint,text,text,uuid)'::regprocedure))>0,
 'supplier payment reversal RPC enforces retailer owner/admin role'
);
select ok(
 position('v_payment.amount_paise-v_reversed' in pg_get_functiondef('private.record_lokli_supplier_invoice_payment_reversal(uuid,bigint,text,text,uuid)'::regprocedure))>0
 and position('Reversal exceeds the unreversed amount' in pg_get_functiondef('private.record_lokli_supplier_invoice_payment_reversal(uuid,bigint,text,text,uuid)'::regprocedure))>0,
 'supplier payment reversal cannot exceed the original payment net of prior reversals'
);
select ok(
 position('purchase_supplier_invoice_payment_reversals' in pg_get_functiondef('private.record_lokli_supplier_invoice_payment(uuid,bigint,text,date,text,text,uuid)'::regprocedure))>0
 and position('purchase_supplier_invoice_payment_reversals' in pg_get_functiondef('public.send_lokli_supplier_invoice_reminder(uuid,text)'::regprocedure))>0,
 'payment and reminder ledger integrity guards calculate net payments after reversals'
);


select ok(
  not exists (
    select 1
    from pg_constraint c
    join pg_attribute a on a.attrelid=c.conrelid and a.attnum=any(c.conkey)
    where c.conrelid='public.inventory_batches'::regclass
      and c.contype='u'
      and a.attname='goods_receipt_item_id'
  ),
  'one GRN receipt line can be split across multiple inventory batch lots'
);
select ok(
  position('v_line->''lots''' in pg_get_functiondef('private.receive_lokli_purchase_order(uuid,uuid,uuid,jsonb,text)'::regprocedure))>0,
  'GRN RPC consumes the batch-lot array submitted by the retailer UI'
);

select ok(
 position('private.has_org_role' in pg_get_functiondef('private.record_lokli_supplier_invoice_payment(uuid,bigint,text,date,text,text,uuid)'::regprocedure))>0,
 'supplier invoice payment RPC enforces retailer owner/admin role'
);
select ok(
 position('private.has_org_role' in pg_get_functiondef('private.set_lokli_supplier_invoice_due_date(uuid,date)'::regprocedure))>0,
 'supplier invoice due-date mutation enforces retailer owner/admin role'
);
select ok(
 position('private.has_org_role' in pg_get_functiondef('public.send_lokli_supplier_invoice_reminder(uuid,text)'::regprocedure))>0,
 'supplier payment reminder enforces supplier owner/admin role'
);
select ok(
 position('v_reserved_pending' in pg_get_functiondef('public.send_lokli_supplier_invoice_reminder(uuid,text)'::regprocedure))>0
 and position('v_adjustments' in pg_get_functiondef('public.send_lokli_supplier_invoice_reminder(uuid,text)'::regprocedure))>0,
 'supplier reminder amount deducts applied and pending adjustment notes'
);

select ok(
 position('v_ledger_paid<>v_invoice.paid_amount_paise' in pg_get_functiondef('private.record_lokli_supplier_invoice_payment(uuid,bigint,text,date,text,text,uuid)'::regprocedure))>0,
 'payment recording fails closed when invoice paid snapshot differs from payment ledger'
);
select ok(
 position('v_ledger_paid<>v_invoice.paid_amount_paise' in pg_get_functiondef('public.send_lokli_supplier_invoice_reminder(uuid,text)'::regprocedure))>0,
 'payment reminders fail closed when invoice paid snapshot differs from payment ledger'
);
select ok(
 position('pg_advisory_xact_lock' in pg_get_functiondef('private.record_lokli_supplier_invoice_payment(uuid,bigint,text,date,text,text,uuid)'::regprocedure))>0,
 'concurrent supplier payment attempts serialize on the retailer-supplier UTR key'
);
select ok(
 position('This UPI reference or bank UTR is already recorded' in pg_get_functiondef('private.record_lokli_supplier_invoice_payment(uuid,bigint,text,date,text,text,uuid)'::regprocedure))>0
 and position('regexp_replace' in pg_get_functiondef('private.record_lokli_supplier_invoice_payment(uuid,bigint,text,date,text,text,uuid)'::regprocedure))>0,
 'normalized UPI references and bank UTRs cannot be recorded twice within the same trading pair'
);


select ok(
 position('private.has_org_role' in pg_get_functiondef('private.open_lokli_supplier_invoice_dispute(uuid,text)'::regprocedure))>0,
 'raising a supplier invoice dispute requires retailer owner/admin role'
);
select ok(
 position('private.has_org_role' in pg_get_functiondef('private.respond_lokli_supplier_invoice_dispute(uuid,text)'::regprocedure))>0,
 'supplier dispute response requires supplier owner/admin role'
);
select ok(
 position('private.has_org_role' in pg_get_functiondef('private.resolve_lokli_supplier_invoice_dispute(uuid,text,text)'::regprocedure))>0
 and position('for update of i' in lower(pg_get_functiondef('private.resolve_lokli_supplier_invoice_dispute(uuid,text,text)'::regprocedure)))>0,
 'dispute resolution requires retailer owner/admin and locks invoice before dispute'
);

select ok(
 position('private.has_org_role' in pg_get_functiondef('private.create_lokli_supplier_adjustment_note(uuid,text,text,date,text,text,bigint,bigint,bigint,bigint,bigint,bigint)'::regprocedure))>0,
 'supplier credit and retailer debit note creation requires issuer owner/admin role'
);
select ok(
 position('private.has_org_role' in pg_get_functiondef('private.respond_lokli_supplier_adjustment_note(uuid,boolean,text)'::regprocedure))>0,
 'adjustment note acceptance or rejection requires receiving party owner/admin role'
);
select ok(
 position('private.create_lokli_supplier_adjustment_note(' in pg_get_functiondef('private.create_lokli_supplier_adjustment_note_v2(uuid,text,text,date,text,text,bigint,jsonb)'::regprocedure))>0,
 'SKU-wise adjustment note creation routes through the guarded financial note creator'
);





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
select ok(
  not exists (
    select 1
    from pg_class c
    join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relkind='r'
      and (
        has_table_privilege('anon',c.oid,'TRUNCATE')
        or has_table_privilege('authenticated',c.oid,'TRUNCATE')
      )
  ),
  'anon and authenticated cannot TRUNCATE any public table'
);


-- Two-tenant fixture: two unrelated supplier/retailer pairs and one outsider.
insert into auth.users (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
values
 ('00000000-0000-0000-0000-000000000101','authenticated','authenticated','lokli-rls-retailer-a@example.test','',now(),'{}'::jsonb,'{}'::jsonb),
 ('00000000-0000-0000-0000-000000000102','authenticated','authenticated','lokli-rls-supplier-a@example.test','',now(),'{}'::jsonb,'{}'::jsonb),
 ('00000000-0000-0000-0000-000000000103','authenticated','authenticated','lokli-rls-outsider@example.test','',now(),'{}'::jsonb,'{}'::jsonb),
 ('00000000-0000-0000-0000-000000000104','authenticated','authenticated','lokli-rls-staff@example.test','',now(),'{}'::jsonb,'{}'::jsonb)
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
 ('00000000-0000-0000-0000-000000000202','00000000-0000-0000-0000-000000000102','owner','active'),
 ('00000000-0000-0000-0000-000000000201','00000000-0000-0000-0000-000000000104','staff','active'),
 ('00000000-0000-0000-0000-000000000202','00000000-0000-0000-0000-000000000104','staff','active')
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


-- Supplier-retailer trade terms: private table access, party-scoped RPCs,
-- acceptance/rejection/revocation, and immutable purchase-order snapshots.
select has_table('public', 'supplier_retailer_trade_terms', 'supplier-retailer trade terms table exists');
select ok(
  coalesce((select c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname = 'supplier_retailer_trade_terms'), false),
  'RLS is enabled on supplier-retailer trade terms'
);
select ok(not has_table_privilege('anon', 'public.supplier_retailer_trade_terms', 'SELECT'), 'anon cannot read commercial terms directly');
select ok(not has_table_privilege('authenticated', 'public.supplier_retailer_trade_terms', 'SELECT'), 'authenticated cannot bypass scoped commercial terms RPC');

set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000103',true);
select throws_ok(
  $$select * from public.list_lokli_supplier_trade_terms('00000000-0000-0000-0000-000000000203')$$,
  '42501', null, 'unrelated user cannot list another retailer commercial terms'
);
select throws_ok(
  $$select * from public.get_lokli_trade_term_counterparties('00000000-0000-0000-0000-000000000201')$$,
  '42501', null, 'unrelated user cannot browse retailer counterparties'
);
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000104',true);
select throws_ok(
  $$select public.propose_lokli_supplier_trade_terms('00000000-0000-0000-0000-000000000202','00000000-0000-0000-0000-000000000201','cash',0,0,0,0,0,0,null,null,current_date,null)$$,
  '42501', null, 'supplier staff cannot propose financial terms'
);
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000102',true);
select throws_ok(
  $$select public.propose_lokli_supplier_trade_terms(
    '00000000-0000-0000-0000-000000000202',
    '00000000-0000-0000-0000-000000000201',
    'cash',0,0,0,0,0,0,null,null,current_date,current_date - 1
   )$$,
  '22023', null, 'supplier cannot create a proposal that is already expired'
);
select set_config(
  'test.trade_terms_id',
  public.propose_lokli_supplier_trade_terms(
    '00000000-0000-0000-0000-000000000202',
    '00000000-0000-0000-0000-000000000201',
    'credit',30,10000000,2.5,7,7.5,500000,'Supplier-paid freight','Returns within 7 days',current_date,null
  )::text,
  true
);
select ok(current_setting('test.trade_terms_id',true) is not null, 'supplier can submit a scoped credit and discount proposal');
select is(
  (select count(*)::int from public.get_lokli_trade_term_counterparties('00000000-0000-0000-0000-000000000202')),
  2,
  'supplier member can discover active retailer counterparties'
);
select throws_ok(
  $$select public.respond_lokli_supplier_trade_terms(current_setting('test.trade_terms_id')::uuid,'accept')$$,
  '42501', null, 'supplier cannot accept its own proposal'
);
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000104',true);
select throws_ok(
  $$select public.respond_lokli_supplier_trade_terms(current_setting('test.trade_terms_id')::uuid,'accept')$$,
  '42501', null, 'retailer staff cannot accept financial terms'
);
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000101',true);
select lives_ok(
  $$select public.respond_lokli_supplier_trade_terms(current_setting('test.trade_terms_id')::uuid,'accept')$$,
  'retailer can accept the supplier proposal'
);
select is(
  (select t.status from public.list_lokli_supplier_trade_terms('00000000-0000-0000-0000-000000000201') t where t.id=current_setting('test.trade_terms_id')::uuid),
  'accepted',
  'retailer can see accepted terms through scoped RPC'
);
reset role;

insert into public.purchase_orders (
  id,po_number,booking_id,campaign_id,supplier_organization_id,buyer_organization_id,status,
  supplier_name_snapshot,buyer_name_snapshot,order_source,created_by,expected_delivery_date,idempotency_key
) values (
  '00000000-0000-0000-0000-000000000551','RLS-TERMS-PO',null,null,
  '00000000-0000-0000-0000-000000000202','00000000-0000-0000-0000-000000000201',
  'pending_supplier_confirmation','RLS Supplier A','RLS Retailer A','manual_reorder',
  '00000000-0000-0000-0000-000000000101',current_date,
  '00000000-0000-0000-0000-000000000651'
);
select is(
  (select trade_terms_id from public.purchase_orders where id='00000000-0000-0000-0000-000000000551'),
  current_setting('test.trade_terms_id')::uuid,
  'new purchase order snapshots the accepted terms version'
);
select is(
  (select trade_discount_percent_snapshot from public.purchase_orders where id='00000000-0000-0000-0000-000000000551'),
  7.5::numeric,
  'purchase order retains the accepted trade discount snapshot'
);
select throws_ok(
  $$update public.purchase_orders set trade_discount_percent_snapshot=99 where id='00000000-0000-0000-0000-000000000551'$$,
  '55000', null, 'purchase order trade terms snapshot cannot be edited later'
);

set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000104',true);
select throws_ok(
  $$select public.revoke_lokli_supplier_trade_terms(current_setting('test.trade_terms_id')::uuid,'Staff should not revoke')$$,
  '42501', null, 'supplier staff cannot revoke accepted financial terms'
);
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000102',true);
select lives_ok(
  $$select public.revoke_lokli_supplier_trade_terms(current_setting('test.trade_terms_id')::uuid,'Pilot credit review')$$,
  'supplier party can revoke accepted terms'
);
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000101',true);
select is(
  (select t.status from public.list_lokli_supplier_trade_terms('00000000-0000-0000-0000-000000000201') t where t.id=current_setting('test.trade_terms_id')::uuid),
  'revoked',
  'retailer sees the revoked status and retains the terms history'
);
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000102',true);
select set_config(
  'test.trade_terms_id_2',
  public.propose_lokli_supplier_trade_terms(
    '00000000-0000-0000-0000-000000000202',
    '00000000-0000-0000-0000-000000000201',
    'cash',0,0,0,0,1.5,0,'Retailer-paid freight','Damaged goods only',current_date,null
  )::text,
  true
);
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000101',true);
select lives_ok(
  $$select public.respond_lokli_supplier_trade_terms(current_setting('test.trade_terms_id_2')::uuid,'reject')$$,
  'retailer can reject a pending supplier proposal'
);
select is(
  (select t.status from public.list_lokli_supplier_trade_terms('00000000-0000-0000-0000-000000000201') t where t.id=current_setting('test.trade_terms_id_2')::uuid),
  'rejected',
  'rejected proposal remains visible in retailer terms history'
);
reset role;

select * from finish();
rollback;
