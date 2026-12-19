begin;
select plan(8);
select has_table('private','company_admin_promotion_reviews','Admin promotion review queue exists');
select has_function('public','manage_lokli_company_admin_group_buy_lifecycle',array['text','uuid','text','text'],'Admin campaign lifecycle RPC exists');
select ok((select prosecdef from pg_proc where oid='public.manage_lokli_company_admin_group_buy_lifecycle(text,uuid,text,text)'::regprocedure),'Lifecycle RPC is SECURITY DEFINER');
select ok(not has_function_privilege('anon','public.manage_lokli_company_admin_group_buy_lifecycle(text,uuid,text,text)','EXECUTE'),'Anonymous users cannot manage campaigns');
select ok(has_function_privilege('authenticated','public.manage_lokli_company_admin_group_buy_lifecycle(text,uuid,text,text)','EXECUTE'),'Authenticated callers use the permission-checked RPC');
select ok((select pg_get_constraintdef(oid) like '%paused%' from pg_constraint where conname='market_group_buy_campaigns_status_check'),'Retailer campaigns support paused lifecycle state');
select ok((select pg_get_constraintdef(oid) like '%paused%' from pg_constraint where conname='supplier_group_buy_campaigns_status_check'),'Supplier campaigns support paused lifecycle state');
select ok(position('''draft''' in pg_get_functiondef('private.create_lokli_market_group_buy_campaign(uuid,text,text,timestamp with time zone,timestamp with time zone,jsonb)'::regprocedure))>0
 and position('''pending''' in pg_get_functiondef('private.create_lokli_market_group_buy_campaign(uuid,text,text,timestamp with time zone,timestamp with time zone,jsonb)'::regprocedure))>0
 and position('''draft''' in pg_get_functiondef('private.create_lokli_supplier_group_buy_campaign(uuid,text,text,timestamp with time zone,timestamp with time zone,jsonb)'::regprocedure))>0
 and position('''pending''' in pg_get_functiondef('private.create_lokli_supplier_group_buy_campaign(uuid,text,text,timestamp with time zone,timestamp with time zone,jsonb)'::regprocedure))>0,
 'New retailer and supplier group buys wait in the Admin review queue');
select * from finish();
rollback;
