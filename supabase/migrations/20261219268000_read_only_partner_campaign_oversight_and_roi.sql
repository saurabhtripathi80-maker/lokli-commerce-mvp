-- Remove Admin write controls from retailer/supplier-owned group-buy campaigns.
revoke all on function public.manage_lokli_company_admin_group_buy_controls(text,uuid,bigint,integer,integer,text,uuid[],text) from public,anon,authenticated;
revoke all on function public.manage_lokli_company_admin_group_buy_lifecycle(text,uuid,text,text) from public,anon,authenticated;

-- Add actual promotion subsidy spend, remaining budget and ROI to platform campaign analytics.
do $patch$
declare v_definition text;
begin
 v_definition:=pg_get_functiondef('public.get_lokli_company_admin_platform_campaigns()'::regprocedure);
 v_definition:=replace(v_definition,
  $$'attributed_revenue_paise',(select coalesce(sum(e.attributed_revenue_paise),0) from private.company_admin_campaign_events e where e.campaign_id=c.id and e.event_type='conversion' and e.audience_group='exposed'),'exposed_audience'$$,
  $$'attributed_revenue_paise',(select coalesce(sum(e.attributed_revenue_paise),0) from private.company_admin_campaign_events e where e.campaign_id=c.id and e.event_type='conversion' and e.audience_group='exposed'),
  'discount_spend_paise',(select coalesce(sum(e.discount_spend_paise),0) from private.company_admin_campaign_events e where e.campaign_id=c.id),
  'budget_remaining_paise',case when c.budget_paise is null then null else greatest(0,c.budget_paise-(select coalesce(sum(e.discount_spend_paise),0) from private.company_admin_campaign_events e where e.campaign_id=c.id)) end,
  'roi_multiple',case when (select coalesce(sum(e.discount_spend_paise),0) from private.company_admin_campaign_events e where e.campaign_id=c.id)>0 then round((select coalesce(sum(e.attributed_revenue_paise),0) from private.company_admin_campaign_events e where e.campaign_id=c.id and e.event_type='conversion' and e.audience_group='exposed')::numeric/(select coalesce(sum(e.discount_spend_paise),0) from private.company_admin_campaign_events e where e.campaign_id=c.id),2) else null end,
  'exposed_audience'$$);
 execute v_definition;
end;
$patch$;
