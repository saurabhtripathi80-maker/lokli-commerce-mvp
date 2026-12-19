-- Customer campaign delivery, impression/click tracking and exposed-vs-holdout lift measurement.
create table if not exists private.company_admin_campaign_audience_assignments(
 campaign_id uuid not null references private.company_admin_platform_campaigns(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 audience_group text not null check(audience_group in ('exposed','holdout')),
 assigned_at timestamptz not null default now(),
 primary key(campaign_id,user_id)
);
alter table private.company_admin_campaign_events add column if not exists audience_group text not null default 'exposed' check(audience_group in ('exposed','holdout'));
revoke all on private.company_admin_campaign_audience_assignments from public,anon,authenticated;

create or replace function public.get_lokli_customer_platform_campaigns()
returns jsonb language plpgsql security definer set search_path=''
as $function$
declare v_user uuid:=auth.uid(); v_address public.customer_addresses%rowtype; v_campaign record; v_group text; v_result jsonb:='[]'::jsonb;
begin
 if v_user is null then raise exception 'Authentication required' using errcode='28000'; end if;
 if not exists(select 1 from public.profiles p where p.id=v_user and p.role::text='customer' and p.account_status::text='active') then raise exception 'Active customer account required' using errcode='42501'; end if;
 select * into v_address from public.customer_addresses where user_id=v_user order by is_default desc,created_at desc limit 1;
 for v_campaign in
  select c.* from private.company_admin_platform_campaigns c
  where c.status='active' and now()>=c.starts_at and now()<c.ends_at
   and c.audience_level in ('all_customers','new_customers','area','state','time_session')
   and (c.audience_level<>'new_customers' or (select p.created_at from public.profiles p where p.id=v_user)>=now()-coalesce(nullif(c.targeting->>'new_customer_days','')::int,30)*interval '1 day')
   and (c.audience_level<>'area' or ((nullif(c.targeting->>'area','') is null or lower(v_address.locality)=lower(c.targeting->>'area')) and (nullif(c.targeting->>'city','') is null or lower(v_address.city)=lower(c.targeting->>'city'))))
   and (c.audience_level<>'state' or (nullif(c.targeting->>'state','') is not null and lower(v_address.state)=lower(c.targeting->>'state')))
   and (c.audience_level<>'time_session' or ((now() at time zone 'Asia/Kolkata')::time >= (c.targeting->>'session_start')::time and (now() at time zone 'Asia/Kolkata')::time < (c.targeting->>'session_end')::time))
  order by c.created_at desc
 loop
  select a.audience_group into v_group from private.company_admin_campaign_audience_assignments a where a.campaign_id=v_campaign.id and a.user_id=v_user;
  if v_group is null then
   v_group:=case when coalesce(nullif(v_campaign.targeting->>'holdout_percent','')::int,0)>0 and mod(abs(hashtextextended(v_campaign.id::text||':'||v_user::text,0)),100)<least(50,greatest(0,(v_campaign.targeting->>'holdout_percent')::int)) then 'holdout' else 'exposed' end;
   insert into private.company_admin_campaign_audience_assignments(campaign_id,user_id,audience_group) values(v_campaign.id,v_user,v_group) on conflict do nothing;
   select a.audience_group into v_group from private.company_admin_campaign_audience_assignments a where a.campaign_id=v_campaign.id and a.user_id=v_user;
  end if;
  if v_group='exposed' then
   insert into private.company_admin_campaign_events(campaign_id,user_id,event_type,audience_group) values(v_campaign.id,v_user,'impression','exposed') on conflict do nothing;
   v_result:=v_result||jsonb_build_array(jsonb_build_object('id',v_campaign.id,'name',v_campaign.name,'description',v_campaign.description,'campaign_type',v_campaign.campaign_type,'starts_at',v_campaign.starts_at,'ends_at',v_campaign.ends_at,'audience_level',v_campaign.audience_level));
  end if;
 end loop;
 return v_result;
end;
$function$;
revoke all on function public.get_lokli_customer_platform_campaigns() from public,anon;
grant execute on function public.get_lokli_customer_platform_campaigns() to authenticated;

do $patch$
declare v_definition text; nl text:=chr(10);
begin
 v_definition:=pg_get_functiondef('public.place_lokli_checkout_with_coupon(uuid,text,text,uuid,text,uuid)'::regprocedure);
 v_definition:=replace(v_definition,
  'v_checkout_id:=(v_result->>''checkout_group_id'')::uuid;',
  'v_checkout_id:=(v_result->>''checkout_group_id'')::uuid;'||nl||
  ' insert into private.company_admin_campaign_events(campaign_id,user_id,event_type,audience_group,checkout_group_id,attributed_revenue_paise)'||nl||
  ' select a.campaign_id,v_user,''conversion'',''holdout'',v_checkout_id,coalesce((v_result->>''grand_total_paise'')::bigint,0)'||nl||
  ' from private.company_admin_campaign_audience_assignments a'||nl||
  ' join private.company_admin_platform_campaigns c on c.id=a.campaign_id'||nl||
  ' where a.user_id=v_user and a.audience_group=''holdout'' and c.status in (''active'',''completed'') and c.starts_at<=now() and c.ends_at>=now()'||nl||
  ' on conflict do nothing;');
 v_definition:=replace(v_definition,
  'if v_user is null then raise exception ''Authentication required'' using errcode=''28000''; end if;',
  'if v_user is null then raise exception ''Authentication required'' using errcode=''28000''; end if;'||nl||
  ' if not exists(select 1 from public.profiles p where p.id=v_user and p.role::text=''customer'' and p.account_status::text=''active'') then raise exception ''Active customer account required''; end if;');
 v_definition:=replace(v_definition,
  'if p_campaign_id is not null then'||nl||'  if not exists',
  'if p_campaign_id is not null then'||nl||
  '  if not exists(select 1 from private.company_admin_campaign_audience_assignments a where a.campaign_id=p_campaign_id and a.user_id=v_user and a.audience_group=''exposed'') then raise exception ''Campaign is not assigned to this customer''; end if;'||nl||
  '  if not exists');
 v_definition:=replace(v_definition,
  'if p_coupon_code is null or btrim(p_coupon_code)='''' then return v_result; end if;',
  'if p_coupon_code is null or btrim(p_coupon_code)='''' then return v_result; end if;');
 v_definition:=replace(v_definition,
  'select * into v_coupon from private.lokli_platform_coupons where code=upper(btrim(p_coupon_code)) for update;',
  'select * into v_coupon from private.lokli_platform_coupons where code=upper(btrim(p_coupon_code)) for update;');
 v_definition:=replace(v_definition,
  'if not found or v_coupon.status<>''active'' or now()<v_coupon.starts_at or now()>=v_coupon.ends_at then raise exception ''Coupon is not active or has expired''; end if;',
  'if not found or v_coupon.status<>''active'' or now()<v_coupon.starts_at or now()>=v_coupon.ends_at then raise exception ''Coupon is not active or has expired''; end if;'||nl||
  ' if v_coupon.campaign_id is not null and not exists(select 1 from private.company_admin_campaign_audience_assignments a where a.campaign_id=v_coupon.campaign_id and a.user_id=v_user and a.audience_group=''exposed'') then raise exception ''Coupon is not available to this customer''; end if;');
 v_definition:=replace(v_definition,
  'select count(*) into v_count from private.lokli_coupon_redemptions where coupon_id=v_coupon.id and customer_id=v_user;',
  'select count(*) into v_count from private.lokli_coupon_redemptions where coupon_id=v_coupon.id and customer_id=v_user;'||nl||
  ' if (select count(*) from private.lokli_coupon_redemptions where customer_id=v_user and created_at>=now()-interval ''1 hour'')>=5 then insert into private.lokli_coupon_risk_events(coupon_id,customer_id,checkout_group_id,risk_code,detail) values(v_coupon.id,v_user,v_checkout_id,''high_coupon_velocity'',jsonb_build_object(''redemptions_last_hour'',5)); end if;');
 execute v_definition;
 v_definition:=pg_get_functiondef('public.get_lokli_company_admin_platform_campaigns()'::regprocedure);
 v_definition:=replace(v_definition,
  '''attributed_revenue_paise'',(select coalesce(sum(e.attributed_revenue_paise),0) from private.company_admin_campaign_events e where e.campaign_id=c.id and e.event_type=''conversion'')',
  '''attributed_revenue_paise'',(select coalesce(sum(e.attributed_revenue_paise),0) from private.company_admin_campaign_events e where e.campaign_id=c.id and e.event_type=''conversion'' and e.audience_group=''exposed''),'||
  '''exposed_audience'',(select count(*) from private.company_admin_campaign_audience_assignments a where a.campaign_id=c.id and a.audience_group=''exposed''),'||
  '''holdout_audience'',(select count(*) from private.company_admin_campaign_audience_assignments a where a.campaign_id=c.id and a.audience_group=''holdout''),'||
  '''exposed_conversions'',(select count(*) from private.company_admin_campaign_events e where e.campaign_id=c.id and e.event_type=''conversion'' and e.audience_group=''exposed''),'||
  '''holdout_conversions'',(select count(*) from private.company_admin_campaign_events e where e.campaign_id=c.id and e.event_type=''conversion'' and e.audience_group=''holdout''),'||
  '''incremental_conversion_lift_pct'',case when (select count(*) from private.company_admin_campaign_audience_assignments a where a.campaign_id=c.id and a.audience_group=''holdout'')>0 then round(100*((select count(*)::numeric from private.company_admin_campaign_events e where e.campaign_id=c.id and e.event_type=''conversion'' and e.audience_group=''exposed'')/greatest(1,(select count(*) from private.company_admin_campaign_audience_assignments a where a.campaign_id=c.id and a.audience_group=''exposed''))-(select count(*)::numeric from private.company_admin_campaign_events e where e.campaign_id=c.id and e.event_type=''conversion'' and e.audience_group=''holdout'')/greatest(1,(select count(*) from private.company_admin_campaign_audience_assignments a where a.campaign_id=c.id and a.audience_group=''holdout'')))*100,2) else null end');
 execute v_definition;
end;
$patch$;
