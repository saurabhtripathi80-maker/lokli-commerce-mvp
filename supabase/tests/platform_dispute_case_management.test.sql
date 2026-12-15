begin;
select plan(27);

select ok(exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='private' and c.relname='platform_disputes' and c.relrowsecurity),'platform dispute registry is private and RLS-enabled');
select ok(exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='private' and c.relname='platform_dispute_messages' and c.relrowsecurity),'platform dispute messages are private and RLS-enabled');
select ok(exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='private' and c.relname='platform_dispute_events' and c.relrowsecurity),'platform dispute events are private and RLS-enabled');
select ok(
  not has_table_privilege('anon','private.platform_disputes','SELECT')
  and not has_table_privilege('authenticated','private.platform_disputes','SELECT')
  and not has_table_privilege('anon','private.platform_dispute_messages','SELECT')
  and not has_table_privilege('authenticated','private.platform_dispute_messages','SELECT'),
  'participant browser roles cannot read case or message tables directly'
);
select ok(
  not has_table_privilege('service_role','private.platform_disputes','INSERT')
  and not has_table_privilege('service_role','private.platform_disputes','UPDATE')
  and not has_table_privilege('service_role','private.platform_dispute_messages','INSERT')
  and not has_table_privilege('service_role','private.platform_dispute_events','INSERT'),
  'service role cannot bypass the audited dispute RPCs with direct table writes'
);
select ok(
  has_function_privilege('authenticated','public.create_lokli_platform_dispute(text,text,text,uuid,text,uuid)','EXECUTE')
  and not has_function_privilege('anon','public.create_lokli_platform_dispute(text,text,text,uuid,text,uuid)','EXECUTE')
  and has_function_privilege('authenticated','public.list_my_lokli_platform_disputes()','EXECUTE')
  and not has_function_privilege('anon','public.list_my_lokli_platform_disputes()','EXECUTE'),
  'participant case intake and listing are authenticated-only'
);
select ok(
  has_function_privilege('authenticated','public.list_lokli_platform_disputes(text,integer)','EXECUTE')
  and not has_function_privilege('anon','public.list_lokli_platform_disputes(text,integer)','EXECUTE')
  and has_function_privilege('authenticated','public.admin_update_lokli_platform_dispute(uuid,text,text,uuid,text,text)','EXECUTE')
  and not has_function_privilege('anon','public.admin_update_lokli_platform_dispute(uuid,text,text,uuid,text,text)','EXECUTE'),
  'Company Admin case management RPCs are authenticated-only and permission-gated'
);
select ok(
  not has_function_privilege('authenticated','private.can_access_platform_dispute(uuid,uuid)','EXECUTE')
  and not has_function_privilege('authenticated','private.has_platform_dispute_permission(uuid,text)','EXECUTE'),
  'private case authorization helpers are not exposed to participant sessions'
);
select ok(
  exists(select 1 from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relname='supplier_invoice_disputes'
      and t.tgname='supplier_invoice_dispute_platform_case_mirror' and not t.tgisinternal),
  'existing supplier invoice disputes are mirrored into the central case queue'
);
select ok(
  position('source_dispute_id' in pg_get_functiondef('private.mirror_supplier_invoice_dispute_to_platform_case()'::regprocedure))>0
  and position('supplier_response' in pg_get_functiondef('private.mirror_supplier_invoice_dispute_to_platform_case()'::regprocedure))>0,
  'supplier invoice case mirroring preserves the existing response and source reference'
);

create temporary table platform_dispute_test_ids(name text primary key,id uuid not null) on commit drop;

insert into auth.users(id,aud,role,email,encrypted_password,raw_app_meta_data,raw_user_meta_data)
values
 ('11111111-1111-4111-8111-111111111111','authenticated','authenticated','case-customer@example.test','','{}','{}'),
 ('22222222-2222-4222-8222-222222222222','authenticated','authenticated','case-retailer@example.test','','{}','{}'),
 ('33333333-3333-4333-8333-333333333333','authenticated','authenticated','case-supplier@example.test','','{}','{}'),
 ('44444444-4444-4444-8444-444444444444','authenticated','authenticated','case-outsider@example.test','','{}','{}'),
 ('55555555-5555-4555-8555-555555555555','authenticated','authenticated','case-admin@example.test','','{"lokli_identity_type":"company_staff"}','{}');

insert into public.organizations(id,name,organization_type,status,created_by)
values
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','Case Test Retailer','retailer','active','22222222-2222-4222-8222-222222222222'),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','Case Test Supplier','supplier','active','33333333-3333-4333-8333-333333333333');
insert into public.organization_memberships(organization_id,user_id,role,status)
values
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','22222222-2222-4222-8222-222222222222','owner','active'),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','33333333-3333-4333-8333-333333333333','owner','active');
insert into private.company_admin_grants(user_id,staff_role,permissions,grant_reason)
values ('55555555-5555-4555-8555-555555555555','support_disputes_admin',
  array['support.disputes.read','support.disputes.manage']::text[],'Platform dispute support test access');

select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
insert into platform_dispute_test_ids(name,id)
select 'customer_case',public.create_lokli_platform_dispute(
  'account','Customer account support','I need help correcting my account information.'
);
select ok(exists(
  select 1 from private.platform_disputes d join platform_dispute_test_ids t on t.id=d.id
  where t.name='customer_case' and d.claimant_user_id='11111111-1111-4111-8111-111111111111'
    and d.claimant_role='customer' and d.status='open'
),'customer case is bound to the authenticated customer identity');
select is((select count(*)::integer from public.list_my_lokli_platform_disputes()),1,'customer can list their own case');

select set_config('request.jwt.claim.sub','44444444-4444-4444-8444-444444444444',true);
select is((select count(*)::integer from public.list_my_lokli_platform_disputes()),0,'unrelated account cannot discover another customer case');

select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
select public.reply_lokli_platform_dispute(
  (select id from platform_dispute_test_ids where name='customer_case'),
  'I can provide the account verification details.'
);
select is(
  (select count(*)::integer from private.platform_dispute_messages m
   where m.dispute_id=(select id from platform_dispute_test_ids where name='customer_case')),
  2,
  'customer reply is appended to the case conversation'
);

select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
insert into platform_dispute_test_ids(name,id)
select 'retailer_case',public.create_lokli_platform_dispute(
  'store_service','Mart service complaint','The service issue needs review by the Lokli support team.',
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
);
select ok(exists(
  select 1 from private.platform_disputes d join platform_dispute_test_ids t on t.id=d.id
  where t.name='retailer_case' and d.claimant_role='retailer'
    and d.claimant_organization_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
),'retailer case requires and records an active retailer organization membership');

with inserted as (
  insert into private.platform_disputes(
    claimant_user_id,claimant_role,claimant_organization_id,respondent_organization_id,
    category,subject,description
  ) values (
    '22222222-2222-4222-8222-222222222222','retailer',
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    'other','Retailer supplier coordination','Please help resolve this retailer and supplier coordination issue.'
  ) returning id
)
insert into platform_dispute_test_ids(name,id) select 'counterparty_case',id from inserted;

select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',true);
select ok(exists(
  select 1 from public.list_my_lokli_platform_disputes()
  where id=(select id from platform_dispute_test_ids where name='counterparty_case')
),'active respondent supplier membership can access the related case');
select is(
  (select count(*)::integer from public.list_my_lokli_platform_disputes()
   where id=(select id from platform_dispute_test_ids where name='customer_case')),
  0,
  'supplier cannot access an unrelated customer account case'
);

select set_config('request.jwt.claim.sub','55555555-5555-4555-8555-555555555555',true);
select ok(
  (select count(*)::integer from public.list_lokli_platform_disputes())=3,
  'authorized Company Admin can see the central platform case queue'
);
select public.admin_update_lokli_platform_dispute(
  (select id from platform_dispute_test_ids where name='counterparty_case'),
  'under_review','high','55555555-5555-4555-8555-555555555555',null,
  'Internal support review started.'
);
select ok(exists(
  select 1 from private.platform_disputes d
  where d.id=(select id from platform_dispute_test_ids where name='counterparty_case')
    and d.status='under_review' and d.priority='high'
    and d.assigned_admin_user_id='55555555-5555-4555-8555-555555555555'
),'Company Admin can update status, priority and active staff assignment');
select is(
  (select count(*)::integer from public.get_lokli_platform_dispute_messages(
    (select id from platform_dispute_test_ids where name='counterparty_case')
  ) where visibility='internal'),
  1,
  'Company Admin can see the internal case note'
);

select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
select is(
  (select count(*)::integer from public.get_lokli_platform_dispute_messages(
    (select id from platform_dispute_test_ids where name='counterparty_case')
  ) where visibility='internal'),
  0,
  'retailer participant cannot read Company Admin internal notes'
);
select set_config('request.jwt.claim.sub','55555555-5555-4555-8555-555555555555',true);
select public.admin_add_lokli_platform_dispute_message(
  (select id from platform_dispute_test_ids where name='counterparty_case'),
  'Lokli support has received the case and is reviewing the details.',
  'participants'
);
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
select is(
  (select count(*)::integer from public.get_lokli_platform_dispute_messages(
    (select id from platform_dispute_test_ids where name='counterparty_case')
  ) where visibility='participants'),
  1,
  'retailer participant can read the Company Admin public reply'
);

select ok(
  (select count(*)::integer from private.company_admin_audit_events
   where action in ('company_admin.dispute.update','company_admin.dispute.message')
     and target_user_id='22222222-2222-4222-8222-222222222222')=2,
  'Company Admin case actions append company audit events'
);
select ok(
  exists(select 1 from private.platform_dispute_events
    where dispute_id=(select id from platform_dispute_test_ids where name='counterparty_case')
      and event_type='case.admin_updated'),
  'case status changes append immutable lifecycle events'
);

select set_config('request.jwt.claim.sub','44444444-4444-4444-8444-444444444444',true);
select throws_ok(
  $$select * from public.list_lokli_platform_disputes()$$,
  '42501','Company dispute read permission required',
  'ordinary participant cannot open the Company Admin dispute queue'
);
select throws_ok(
  $$select public.admin_update_lokli_platform_dispute(
    (select id from platform_dispute_test_ids where name='counterparty_case'),
    'resolved','normal',null,'Resolved by unauthorized user',null
  )$$,
  '42501','Company dispute management permission required',
  'ordinary participant cannot change Company Admin case status'
);
select throws_ok(
  $$select public.reply_lokli_platform_dispute(
    (select id from platform_dispute_test_ids where name='counterparty_case'),
    'Unauthorized access attempt'
  )$$,
  '42501','Dispute access denied',
  'unrelated participant cannot reply to another organization case'
);

select * from finish();
rollback;
