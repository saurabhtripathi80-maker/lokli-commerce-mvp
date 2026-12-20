begin;
select plan(40);
select has_table('private','company_admin_platform_campaigns','Lokli platform campaigns are stored privately');
select has_table('private','company_admin_campaign_events','Campaign impressions, clicks and conversions are stored');
select has_table('private','company_admin_campaign_audience_assignments','Campaign holdout assignments are stored privately');
select has_table('private','lokli_platform_coupons','Platform coupons are stored privately');
select has_table('private','lokli_coupon_redemptions','Coupon redemptions are stored privately');
select has_table('private','lokli_coupon_risk_events','Coupon risk events are stored privately');
select has_column('public','checkout_groups','coupon_id','Checkout groups record applied coupon');
select has_column('public','checkout_groups','campaign_id','Checkout groups record campaign attribution');
select has_function('public','manage_lokli_company_admin_platform_campaign',array['uuid','text','text','text','text','jsonb','timestamp with time zone','timestamp with time zone','bigint','text'],'Admin can create and manage platform campaigns');
select has_function('public','get_lokli_company_admin_platform_campaigns',array[]::text[],'Admin can read platform campaign analytics');
select has_function('public','manage_lokli_platform_coupon',array['uuid','text','text','text','text','numeric','bigint','bigint','integer','integer','text','jsonb','timestamp with time zone','timestamp with time zone','bigint','text'],'Admin can create and manage coupons');
select has_function('public','preview_lokli_platform_coupon',array['text'],'Customers can preview eligible coupon discounts');
select has_function('public','place_lokli_checkout_with_coupon',array['uuid','text','text','uuid','text','uuid'],'Checkout applies coupons atomically');
select has_function('public','get_lokli_customer_platform_campaigns',array[]::text[],'Customers receive targeted platform campaigns');
select has_function('public','track_lokli_platform_campaign_event',array['uuid','text'],'Campaign impressions and clicks can be tracked');
select has_function('public','run_lokli_promotion_automation',array[]::text[],'Admin can manually run promotion automation');
select has_function('public','get_lokli_company_admin_promotion_risk_overview',array[]::text[],'Admin can review coupon risk alerts');
select has_function('public','update_lokli_market_group_buy_campaign',array['uuid','text','text','timestamp with time zone','timestamp with time zone','jsonb'],'Retailers can edit and reschedule their own group buys');
select has_function('public','update_lokli_supplier_group_buy_campaign',array['uuid','text','text','timestamp with time zone','timestamp with time zone','jsonb'],'Suppliers can edit and reschedule their own group buys');
select has_function('private','is_lokli_customer_in_campaign_segment',array['uuid','text','jsonb'],'Customer campaign segments use live customer and order data');
select ok(position('high_value_customers' in pg_get_functiondef('public.manage_lokli_company_admin_platform_campaign(uuid,text,text,text,text,jsonb,timestamp with time zone,timestamp with time zone,bigint,text)'::regprocedure))>0,'Admin platform campaigns support behavioural customer segments');
select ok(position('incremental_revenue_lift_pct' in pg_get_functiondef('public.get_lokli_company_admin_platform_campaigns()'::regprocedure))>0,'Campaign analytics report incremental revenue lift against holdout groups');
select ok(exists(select 1 from pg_trigger where tgname='lokli_market_group_buy_booking_velocity_risk' and not tgisinternal),'Retailer/customer group-buy booking velocity is monitored');
select ok(exists(select 1 from pg_trigger where tgname='lokli_supplier_group_buy_booking_velocity_risk' and not tgisinternal),'Supplier group-buy booking velocity is monitored');
select ok(position('company_admin_campaign_audience_assignments' in pg_get_functiondef('private.run_lokli_promotion_automation_internal()'::regprocedure))>0 and position('audience_group=''exposed''' in pg_get_functiondef('private.run_lokli_promotion_automation_internal()'::regprocedure))>0,'Automation assigns holdout groups before sending customer campaign notifications');
select ok(not exists(select 1 from information_schema.triggers where trigger_schema='public' and event_object_table in ('market_group_buy_booking_items','supplier_group_buy_booking_items') and trigger_name like 'enforce_company_admin%group_buy_controls'),'Retailer and supplier group buys have no Admin booking-control trigger');
select ok(not has_function_privilege('authenticated','public.manage_lokli_company_admin_group_buy_controls(text,uuid,bigint,integer,integer,text,uuid[],text)','EXECUTE'),'Admin cannot change retailer/supplier campaign budgets or eligibility');
select ok(not has_function_privilege('authenticated','public.manage_lokli_company_admin_group_buy_lifecycle(text,uuid,text,text)','EXECUTE'),'Admin cannot approve, pause or cancel retailer/supplier campaigns');
select ok(not has_function_privilege('anon','public.manage_lokli_platform_coupon(uuid,text,text,text,text,numeric,bigint,bigint,integer,integer,text,jsonb,timestamp with time zone,timestamp with time zone,bigint,text)','EXECUTE'),'Anonymous users cannot manage coupons');
select ok(not has_function_privilege('anon','public.place_lokli_checkout_with_coupon(uuid,text,text,uuid,text,uuid)','EXECUTE'),'Anonymous users cannot redeem coupons');
select ok(position('discount_total_paise' in pg_get_functiondef('public.place_lokli_checkout_with_coupon(uuid,text,text,uuid,text,uuid)'::regprocedure))>0 and position('lokli_coupon_redemptions' in pg_get_functiondef('public.place_lokli_checkout_with_coupon(uuid,text,text,uuid,text,uuid)'::regprocedure))>0,'Checkout writes actual coupon discounts and redemption records');
select ok(position('pending' in pg_get_functiondef('private.create_lokli_market_group_buy_campaign(uuid,text,text,timestamp with time zone,timestamp with time zone,jsonb)'::regprocedure))=0 and position('pending' in pg_get_functiondef('private.create_lokli_supplier_group_buy_campaign(uuid,text,text,timestamp with time zone,timestamp with time zone,jsonb)'::regprocedure))=0,'Retailer and supplier campaigns do not require Admin approval');
select ok(exists(select 1 from cron.job where jobname='lokli-promotion-automation' and schedule='* * * * *'),'Promotion lifecycle automation is scheduled every minute');

select ok(
  has_function_privilege('anon','public.get_lokli_customer_platform_campaigns()','EXECUTE'),
  'guest customer home can read safe public platform campaigns'
);
select ok(
  position('v_user is null then' in lower(pg_get_functiondef('public.get_lokli_customer_platform_campaigns()'::regprocedure)))>0
  and position('c.audience_level = ''all_customers''' in lower(pg_get_functiondef('public.get_lokli_customer_platform_campaigns()'::regprocedure)))>0,
  'anonymous campaign response is limited to active all-customer campaigns'
);
select ok(
  has_function_privilege('authenticated','public.get_lokli_customer_platform_campaigns()','EXECUTE')
  and position('is_lokli_customer_in_campaign_segment' in pg_get_functiondef('public.get_lokli_customer_platform_campaigns()'::regprocedure))>0,
  'signed-in customers retain personalized campaign targeting'
);


select ok(
  (select provolatile = 'v' from pg_proc where oid='public.get_lokli_customer_platform_campaigns()'::regprocedure),
  'customer campaign RPC is volatile because personalized impressions and holdout assignments are persisted'
);


select ok(
  pg_catalog.strpos(
    pg_catalog.regexp_replace(pg_catalog.lower(pg_get_functiondef('public.place_lokli_checkout_with_coupon(uuid,text,text,uuid,text,uuid)'::regprocedure)), '\s+', '', 'g'),
    'frompublic.customer_addresseswhereid=p_address_idanduser_id=v_user;'
  ) > 0,
  'area and state coupon eligibility is checked against the selected checkout address'
);

select has_function('public','preview_lokli_platform_coupon',array['text','uuid'],'Coupon preview accepts the selected delivery address');
select ok(
  pg_catalog.strpos(
    pg_catalog.regexp_replace(pg_catalog.lower(pg_get_functiondef('public.preview_lokli_platform_coupon(text,uuid)'::regprocedure)), '\\s+', '', 'g'),
    'frompublic.customer_addresseswhereid=p_address_idanduser_id=v_user;'
  ) > 0,
  'area and state coupon preview validates the selected customer-owned delivery address'
);
select * from finish();
rollback;
