-- Extend Lokli platform targeting to real customer behaviour segments.
alter table private.company_admin_platform_campaigns drop constraint if exists company_admin_platform_campaigns_audience_level_check;
alter table private.company_admin_platform_campaigns add constraint company_admin_platform_campaigns_audience_level_check
 check(audience_level=any(array['all_customers','new_customers','first_order_customers','repeat_customers','inactive_customers','high_value_customers','area','state','all_retailers','new_retailers','retailers','suppliers','manufacturers','time_session']::text[]));

create or replace function private.is_lokli_customer_in_campaign_segment(p_user_id uuid,p_level text,p_targeting jsonb)
returns boolean language plpgsql stable security definer set search_path=''
as $function$
declare v_profile public.profiles%rowtype; v_address public.customer_addresses%rowtype; v_now time;
begin
 select * into v_profile from public.profiles where id=p_user_id and role::text='customer' and account_status::text='active';
 if not found then return false; end if;
 if p_level='all_customers' then return true; end if;
 if p_level='new_customers' then return v_profile.created_at>=now()-coalesce(nullif(p_targeting->>'new_customer_days','')::int,30)*interval '1 day'; end if;
 if p_level='first_order_customers' then return not exists(select 1 from public.checkout_groups where customer_id=p_user_id and status='placed'); end if;
 if p_level='repeat_customers' then return (select count(*) from public.checkout_groups where customer_id=p_user_id and status='placed')>=2; end if;
 if p_level='inactive_customers' then return not exists(select 1 from public.checkout_groups where customer_id=p_user_id and status='placed' and created_at>=now()-coalesce(nullif(p_targeting->>'inactive_days','')::int,30)*interval '1 day'); end if;
 if p_level='high_value_customers' then return (select coalesce(sum(grand_total_paise),0) from public.checkout_groups where customer_id=p_user_id and status='placed' and created_at>=now()-interval '90 days')>=coalesce(nullif(p_targeting->>'min_spend_paise','')::bigint,500000); end if;
 if p_level in ('area','state') then
  select * into v_address from public.customer_addresses where user_id=p_user_id order by is_default desc,created_at desc limit 1;
  if p_level='area' then return (nullif(p_targeting->>'area','') is null or lower(v_address.locality)=lower(p_targeting->>'area')) and (nullif(p_targeting->>'city','') is null or lower(v_address.city)=lower(p_targeting->>'city')); end if;
  return nullif(p_targeting->>'state','') is not null and lower(v_address.state)=lower(p_targeting->>'state');
 end if;
 if p_level='time_session' then
  v_now:=(now() at time zone 'Asia/Kolkata')::time;
  return v_now >= (p_targeting->>'session_start')::time and v_now < (p_targeting->>'session_end')::time;
 end if;
 return false;
end;
$function$;
revoke all on function private.is_lokli_customer_in_campaign_segment(uuid,text,jsonb) from public,anon,authenticated;

create or replace function private.company_admin_campaign_audience_count(p_level text,p_targeting jsonb)
returns bigint language plpgsql stable security definer set search_path=''
as $function$
declare v_count bigint; v_state text:=nullif(btrim(p_targeting->>'state'),''); v_area text:=nullif(btrim(p_targeting->>'area'),'');
begin
 if p_level in ('all_customers','new_customers','first_order_customers','repeat_customers','inactive_customers','high_value_customers','area','state','time_session') then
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
  $$p_audience_level not in ('all_customers','new_customers','area','state','all_retailers','new_retailers','retailers','suppliers','manufacturers','time_session')$$,
  $$p_audience_level not in ('all_customers','new_customers','first_order_customers','repeat_customers','inactive_customers','high_value_customers','area','state','all_retailers','new_retailers','retailers','suppliers','manufacturers','time_session')$$);
 execute v_definition;
 v_definition:=pg_get_functiondef('public.get_lokli_customer_platform_campaigns()'::regprocedure);
 v_definition:=replace(v_definition,
  $$c.audience_level in ('all_customers','new_customers','area','state','time_session')$$,
  $$c.audience_level in ('all_customers','new_customers','first_order_customers','repeat_customers','inactive_customers','high_value_customers','area','state','time_session')$$);
 v_definition:=replace(v_definition,
  $$and (c.audience_level<>'new_customers' or (select p.created_at from public.profiles p where p.id=v_user)>=now()-coalesce(nullif(c.targeting->>'new_customer_days','')::int,30)*interval '1 day')
   and (c.audience_level<>'area' or ((nullif(c.targeting->>'area','') is null or lower(v_address.locality)=lower(c.targeting->>'area')) and (nullif(c.targeting->>'city','') is null or lower(v_address.city)=lower(c.targeting->>'city')))
   and (c.audience_level<>'state' or (nullif(c.targeting->>'state','') is not null and lower(v_address.state)=lower(c.targeting->>'state')))
   and (c.audience_level<>'time_session' or ((now() at time zone 'Asia/Kolkata')::time >= (c.targeting->>'session_start')::time and (now() at time zone 'Asia/Kolkata')::time < (c.targeting->>'session_end')::time))$$,
  $$and private.is_lokli_customer_in_campaign_segment(v_user,c.audience_level,c.targeting)$$);
 execute v_definition;
 v_definition:=pg_get_functiondef('private.run_lokli_promotion_automation_internal()'::regprocedure);
 v_definition:=replace(v_definition,
  $$if c.audience_level in ('all_customers','new_customers','area','state','time_session') then$$,
  $$if c.audience_level in ('all_customers','new_customers','first_order_customers','repeat_customers','inactive_customers','high_value_customers','area','state','time_session') then$$);
 v_definition:=replace(v_definition,
  $$and (c.audience_level<>'new_customers' or p.created_at>=now()-coalesce(nullif(c.targeting->>'new_customer_days','')::int,30)*interval '1 day')
    and (c.audience_level<>'area' or exists(select 1 from public.customer_addresses a where a.user_id=p.id and (nullif(c.targeting->>'area','') is null or lower(a.locality)=lower(c.targeting->>'area')) and (nullif(c.targeting->>'city','') is null or lower(a.city)=lower(c.targeting->>'city')))
    and (c.audience_level<>'state' or exists(select 1 from public.customer_addresses a where a.user_id=p.id and lower(a.state)=lower(c.targeting->>'state')))$$,
  $$and private.is_lokli_customer_in_campaign_segment(p.id,c.audience_level,c.targeting)$$);
 execute v_definition;
end;
$patch$;
