-- Make audience estimates independent of the current session window and add incremental revenue lift.
create or replace function private.company_admin_campaign_audience_count(p_level text,p_targeting jsonb)
returns bigint language plpgsql stable security definer set search_path=''
as $function$
declare v_count bigint; v_state text:=nullif(btrim(p_targeting->>'state'),''); v_area text:=nullif(btrim(p_targeting->>'area'),'');
begin
 if p_level='time_session' then
  select count(*) into v_count from public.profiles p where p.role::text='customer' and p.account_status::text='active';
 elsif p_level in ('all_customers','new_customers','first_order_customers','repeat_customers','inactive_customers','high_value_customers','area','state') then
  select count(*) into v_count from public.profiles p where private.is_lokli_customer_in_campaign_segment(p.id,p_level,p_targeting);
 elsif p_level in ('all_retailers','new_retailers','retailers','suppliers','manufacturers') then
  select count(distinct o.id) into v_count from public.organizations o
  where o.status='active'
   and o.organization_type=case when p_level in ('all_retailers','new_retailers','retailers') then 'retailer' when p_level='suppliers' then 'supplier' else 'manufacturer' end
   and (p_level<>'new_retailers' or o.created_at>=now()-coalesce(nullif(p_targeting->>'new_retailer_days','')::int,30)*interval '1 day')
   and (v_state is null or exists(select 1 from public.stores s where s.organization_id=o.id and lower(s.state)=lower(v_state)))
   and (v_area is null or exists(select 1 from public.stores s where s.organization_id=o.id and lower(s.locality)=lower(v_area)));
 else v_count:=0;
 end if;
 return coalesce(v_count,0);
end;
$function$;

do $patch$
declare v_definition text;
begin
 v_definition:=pg_get_functiondef('public.manage_lokli_company_admin_platform_campaign(uuid,text,text,text,text,jsonb,timestamp with time zone,timestamp with time zone,bigint,text)'::regprocedure);
 v_definition:=replace(v_definition,
  $$if p_audience_level='time_session' and (nullif(p_targeting->>'session_start','') is null or nullif(p_targeting->>'session_end','') is null) then raise exception 'Time-session campaigns require session_start and session_end'; end if;$$,
  $$if p_audience_level='time_session' and (nullif(p_targeting->>'session_start','') is null or nullif(p_targeting->>'session_end','') is null or (p_targeting->>'session_end')::time<=(p_targeting->>'session_start')::time) then raise exception 'Time-session campaigns require a valid same-day session window'; end if;$$);
 execute v_definition;
 v_definition:=pg_get_functiondef('public.get_lokli_company_admin_platform_campaigns()'::regprocedure);
 v_definition:=replace(v_definition,
  $$'discount_spend_paise',(select coalesce(sum(e.discount_spend_paise),0) from private.company_admin_campaign_events e where e.campaign_id=c.id),
  'budget_remaining_paise'$$,
  $$'discount_spend_paise',(select coalesce(sum(e.discount_spend_paise),0) from private.company_admin_campaign_events e where e.campaign_id=c.id),
  'exposed_revenue_paise',(select coalesce(sum(e.attributed_revenue_paise),0) from private.company_admin_campaign_events e where e.campaign_id=c.id and e.event_type='conversion' and e.audience_group='exposed'),
  'holdout_revenue_paise',(select coalesce(sum(e.attributed_revenue_paise),0) from private.company_admin_campaign_events e where e.campaign_id=c.id and e.event_type='conversion' and e.audience_group='holdout'),
  'incremental_revenue_lift_pct',case when (select coalesce(sum(e.attributed_revenue_paise),0) from private.company_admin_campaign_events e where e.campaign_id=c.id and e.event_type='conversion' and e.audience_group='holdout')>0 and (select count(*) from private.company_admin_campaign_audience_assignments a where a.campaign_id=c.id and a.audience_group='holdout')>0 then round((((select coalesce(sum(e.attributed_revenue_paise),0)::numeric from private.company_admin_campaign_events e where e.campaign_id=c.id and e.event_type='conversion' and e.audience_group='exposed')/greatest(1,(select count(*) from private.company_admin_campaign_audience_assignments a where a.campaign_id=c.id and a.audience_group='exposed')))/((select coalesce(sum(e.attributed_revenue_paise),0)::numeric from private.company_admin_campaign_events e where e.campaign_id=c.id and e.event_type='conversion' and e.audience_group='holdout')/greatest(1,(select count(*) from private.company_admin_campaign_audience_assignments a where a.campaign_id=c.id and a.audience_group='holdout')))-1)*100,2) else null end,
  'budget_remaining_paise'$$);
 execute v_definition;
end;
$patch$;
