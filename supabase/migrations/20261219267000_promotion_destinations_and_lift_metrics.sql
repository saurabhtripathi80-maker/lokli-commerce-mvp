-- Correct in-app campaign destinations and measure unique converted customers for lift.
do $patch$
declare v_definition text;
begin
 v_definition:=pg_get_functiondef('private.run_lokli_promotion_automation_internal()'::regprocedure);
 v_definition:=replace(v_definition,$$'/supplier/promotions'$$,$$'/supplier'$$);
 v_definition:=replace(v_definition,$$'/manufacturer/offers'$$,$$'/manufacturer'$$);
 v_definition:=replace(v_definition,$$'/customer/offers'$$,$$'/customer'$$);
 execute v_definition;
 v_definition:=pg_get_functiondef('public.get_lokli_company_admin_platform_campaigns()'::regprocedure);
 v_definition:=replace(v_definition,
  $$'exposed_conversions',(select count(*) from private.company_admin_campaign_events e where e.campaign_id=c.id and e.event_type='conversion' and e.audience_group='exposed')$$,
  $$'exposed_conversions',(select count(distinct e.user_id) from private.company_admin_campaign_events e where e.campaign_id=c.id and e.event_type='conversion' and e.audience_group='exposed')$$);
 v_definition:=replace(v_definition,
  $$'holdout_conversions',(select count(*) from private.company_admin_campaign_events e where e.campaign_id=c.id and e.event_type='conversion' and e.audience_group='holdout')$$,
  $$'holdout_conversions',(select count(distinct e.user_id) from private.company_admin_campaign_events e where e.campaign_id=c.id and e.event_type='conversion' and e.audience_group='holdout')$$);
 v_definition:=replace(v_definition,
  $$select count(*)::numeric from private.company_admin_campaign_events e where e.campaign_id=c.id and e.event_type='conversion' and e.audience_group='exposed'$$,
  $$select count(distinct e.user_id)::numeric from private.company_admin_campaign_events e where e.campaign_id=c.id and e.event_type='conversion' and e.audience_group='exposed'$$);
 v_definition:=replace(v_definition,
  $$select count(*)::numeric from private.company_admin_campaign_events e where e.campaign_id=c.id and e.event_type='conversion' and e.audience_group='holdout'$$,
  $$select count(distinct e.user_id)::numeric from private.company_admin_campaign_events e where e.campaign_id=c.id and e.event_type='conversion' and e.audience_group='holdout'$$);
 execute v_definition;
end;
$patch$;
