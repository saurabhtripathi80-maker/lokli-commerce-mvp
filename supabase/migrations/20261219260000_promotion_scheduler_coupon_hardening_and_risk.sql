-- Run scheduled promotion transitions automatically and harden coupon targeting / attribution.
create or replace function private.run_lokli_promotion_automation_internal()
returns jsonb language plpgsql security definer set search_path=''
as $function$
declare v_started integer:=0; v_completed integer:=0; v_coupon_started integer:=0; v_coupon_expired integer:=0; v_notifications integer:=0; c record; v_path text; v_added integer;
begin
 update private.company_admin_platform_campaigns set status='active',updated_at=now() where status='scheduled' and starts_at<=now() and ends_at>now();
 get diagnostics v_started=row_count;
 update private.company_admin_platform_campaigns set status='completed',updated_at=now() where status in ('active','paused','scheduled') and ends_at<=now();
 get diagnostics v_completed=row_count;
 update private.lokli_platform_coupons set status='active',updated_at=now() where status='scheduled' and starts_at<=now() and ends_at>now();
 get diagnostics v_coupon_started=row_count;
 update private.lokli_platform_coupons set status='expired',updated_at=now() where status in ('active','scheduled') and ends_at<=now();
 get diagnostics v_coupon_expired=row_count;
 for c in select * from private.company_admin_platform_campaigns where status='active' and activation_notified_at is null for update loop
  if c.audience_level='time_session' then
   if (now() at time zone 'Asia/Kolkata')::time < (c.targeting->>'session_start')::time or (now() at time zone 'Asia/Kolkata')::time >= (c.targeting->>'session_end')::time then continue; end if;
  end if;
  v_path:=case when c.audience_level in ('all_retailers','new_retailers','retailers') then '/retailer/promotions' when c.audience_level='suppliers' then '/supplier/promotions' when c.audience_level='manufacturers' then '/manufacturer/offers' else '/customer/offers' end;
  if c.audience_level in ('all_customers','new_customers','area','state','time_session') then
   insert into public.user_notifications(recipient_user_id,notification_type,title,body,target_path,source_event_id)
   select p.id,'platform_campaign',c.name,coalesce(c.description,'A new Lokli campaign is available.'),v_path,c.id
   from public.profiles p
   where p.role::text='customer' and p.account_status::text='active'
    and (c.audience_level<>'new_customers' or p.created_at>=now()-coalesce(nullif(c.targeting->>'new_customer_days','')::int,30)*interval '1 day')
    and (c.audience_level<>'area' or exists(select 1 from public.customer_addresses a where a.user_id=p.id and (nullif(c.targeting->>'area','') is null or lower(a.locality)=lower(c.targeting->>'area')) and (nullif(c.targeting->>'city','') is null or lower(a.city)=lower(c.targeting->>'city'))))
    and (c.audience_level<>'state' or exists(select 1 from public.customer_addresses a where a.user_id=p.id and lower(a.state)=lower(c.targeting->>'state')))
    and not exists(select 1 from public.user_notifications n where n.recipient_user_id=p.id and n.source_event_id=c.id);
  else
   insert into public.user_notifications(recipient_user_id,notification_type,title,body,target_path,source_event_id)
   select distinct om.user_id,'platform_campaign',c.name,coalesce(c.description,'A new Lokli campaign is available.'),v_path,c.id
   from public.organization_memberships om join public.organizations o on o.id=om.organization_id
   where om.status='active' and o.status='active'
    and o.organization_type=case when c.audience_level in ('all_retailers','new_retailers','retailers') then 'retailer' when c.audience_level='suppliers' then 'supplier' else 'manufacturer' end
    and (c.audience_level<>'new_retailers' or o.created_at>=now()-coalesce(nullif(c.targeting->>'new_retailer_days','')::int,30)*interval '1 day')
    and (nullif(c.targeting->>'state','') is null or exists(select 1 from public.stores s where s.organization_id=o.id and lower(s.state)=lower(c.targeting->>'state')))
    and (nullif(c.targeting->>'area','') is null or exists(select 1 from public.stores s where s.organization_id=o.id and lower(s.locality)=lower(c.targeting->>'area')))
    and not exists(select 1 from public.user_notifications n where n.recipient_user_id=om.user_id and n.source_event_id=c.id);
  end if;
  get diagnostics v_added=row_count; v_notifications:=v_notifications+v_added;
  update private.company_admin_platform_campaigns set activation_notified_at=now() where id=c.id;
 end loop;
 return jsonb_build_object('campaigns_activated',v_started,'campaigns_completed',v_completed,'coupons_activated',v_coupon_started,'coupons_expired',v_coupon_expired,'notifications_created',v_notifications);
end;
$function$;
revoke all on function private.run_lokli_promotion_automation_internal() from public,anon,authenticated;

create or replace function public.run_lokli_promotion_automation()
returns jsonb language plpgsql security definer set search_path=''
as $function$
declare v_actor uuid:=auth.uid();
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 if not exists(select 1 from private.company_admin_grants g where g.user_id=v_actor and g.grant_status='active' and g.revoked_at is null and (g.staff_role='super_admin' or g.permissions @> array['platform.manage']::text[])) then raise exception 'Company Admin platform.manage permission required' using errcode='42501'; end if;
 return private.run_lokli_promotion_automation_internal();
end;
$function$;
revoke all on function public.run_lokli_promotion_automation() from public,anon;
grant execute on function public.run_lokli_promotion_automation() to authenticated;

do $schedule$
declare v_job_id bigint;
begin
 for v_job_id in select jobid from cron.job where jobname='lokli-promotion-automation' loop
  perform cron.unschedule(v_job_id);
 end loop;
 perform cron.schedule('lokli-promotion-automation','* * * * *','select private.run_lokli_promotion_automation_internal();');
end;
$schedule$;

do $coupon_fix$
declare v_definition text; nl text:=chr(10);
begin
 v_definition:=pg_get_functiondef('public.manage_lokli_platform_coupon(uuid,text,text,text,text,numeric,bigint,bigint,integer,integer,text,jsonb,timestamp with time zone,timestamp with time zone,bigint,text)'::regprocedure);
 v_definition:=replace(v_definition,
  $$p_audience_level not in ('all_customers','new_customers','area','state','all_retailers','new_retailers','retailers','suppliers','manufacturers')$$,
  $$p_audience_level not in ('all_customers','new_customers','area','state')$$);
 v_definition:=replace(v_definition,
  'returning id into v_id;'||nl||'  else',
  'returning id into v_id;'||nl||'   update private.lokli_platform_coupons set campaign_id=nullif(p_targeting->>''campaign_id'','''')::uuid where id=v_id;'||nl||'  else');
 v_definition:=replace(v_definition,
  'where id=p_coupon_id returning id into v_id;'||nl||'  end if;',
  'where id=p_coupon_id returning id into v_id;'||nl||'   update private.lokli_platform_coupons set campaign_id=nullif(p_targeting->>''campaign_id'','''')::uuid where id=v_id;'||nl||'  end if;');
 execute v_definition;
 v_definition:=pg_get_functiondef('public.preview_lokli_platform_coupon(text)'::regprocedure);
 v_definition:=replace(v_definition,
  'if v_user is null then raise exception ''Authentication required'' using errcode=''28000''; end if;',
  'if v_user is null then raise exception ''Authentication required'' using errcode=''28000''; end if;'||nl||' if not exists(select 1 from public.profiles p where p.id=v_user and p.role::text=''customer'' and p.account_status::text=''active'') then raise exception ''Active customer account required''; end if;');
 v_definition:=replace(v_definition,
  'if v_coupon.audience_level=''new_customers'' and exists(select 1 from public.checkout_groups where customer_id=v_user and status=''placed'') then raise exception ''This coupon is for new customers''; end if;',
  'if v_coupon.budget_paise is not null and (select coalesce(sum(discount_paise),0) from private.lokli_coupon_redemptions where coupon_id=v_coupon.id)>=v_coupon.budget_paise then raise exception ''Coupon budget has been exhausted''; end if;'||nl||' if v_coupon.audience_level=''new_customers'' and exists(select 1 from public.checkout_groups where customer_id=v_user and status=''placed'') then raise exception ''This coupon is for new customers''; end if;');
 v_definition:=replace(v_definition,
  '''coupon_id'',v_coupon.id,''code'',v_coupon.code',
  '''coupon_id'',v_coupon.id,''campaign_id'',v_coupon.campaign_id,''code'',v_coupon.code');
 execute v_definition;
 v_definition:=pg_get_functiondef('public.place_lokli_checkout_with_coupon(uuid,text,text,uuid,text,uuid)'::regprocedure);
 v_definition:=replace(v_definition,
  'v_discount:=least(v_discount,v_subtotal);',
  'v_discount:=least(v_discount,v_subtotal);'||nl||' if p_campaign_id is not null and exists(select 1 from private.company_admin_platform_campaigns c where c.id=p_campaign_id and c.budget_paise is not null and (select coalesce(sum(e.discount_spend_paise),0) from private.company_admin_campaign_events e where e.campaign_id=c.id)+v_discount>c.budget_paise) then raise exception ''Platform campaign subsidy budget has been exhausted''; end if;');
 v_definition:=replace(v_definition,
  'set attributed_revenue_paise=greatest(0,v_subtotal-v_discount) where campaign_id=p_campaign_id',
  'set attributed_revenue_paise=greatest(0,v_subtotal-v_discount),discount_spend_paise=v_discount where campaign_id=p_campaign_id');
 execute v_definition;
end;
$coupon_fix$;

create or replace function public.get_lokli_company_admin_promotion_risk_overview()
returns jsonb language plpgsql stable security definer set search_path=''
as $function$
declare v_actor uuid:=auth.uid();
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 if not exists(select 1 from private.company_admin_grants g where g.user_id=v_actor and g.grant_status='active' and g.revoked_at is null and (g.staff_role='super_admin' or g.permissions @> array['platform.read']::text[])) then raise exception 'Company Admin platform.read permission required' using errcode='42501'; end if;
 return jsonb_build_object(
  'risk_events',(select count(*) from private.lokli_coupon_risk_events),
  'high_coupon_velocity',(select count(*) from private.lokli_coupon_risk_events where risk_code='high_coupon_velocity'),
  'recent_events',(select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'coupon_id',r.coupon_id,'customer_id',r.customer_id,'risk_code',r.risk_code,'detail',r.detail,'created_at',r.created_at) order by r.created_at desc),'[]'::jsonb) from (select * from private.lokli_coupon_risk_events order by created_at desc limit 50) r),
  'repeat_redemption_customers',(select count(*) from (select customer_id from private.lokli_coupon_redemptions where created_at>=now()-interval '24 hours' group by customer_id having count(*)>=5) x)
 );
end;
$function$;
revoke all on function public.get_lokli_company_admin_promotion_risk_overview() from public,anon;
grant execute on function public.get_lokli_company_admin_promotion_risk_overview() to authenticated;
