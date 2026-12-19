-- Assign the full eligible customer audience to exposed/holdout before sending campaign notifications.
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
  v_path:=case when c.audience_level in ('all_retailers','new_retailers','retailers') then '/retailer/promotions' when c.audience_level='suppliers' then '/supplier' when c.audience_level='manufacturers' then '/manufacturer' else '/customer' end;
  if c.audience_level in ('all_customers','new_customers','first_order_customers','repeat_customers','inactive_customers','high_value_customers','area','state','time_session') then
   insert into private.company_admin_campaign_audience_assignments(campaign_id,user_id,audience_group)
   select c.id,p.id,case when coalesce(nullif(c.targeting->>'holdout_percent','')::int,0)>0 and mod(abs(hashtextextended(c.id::text||':'||p.id::text,0)),100)<least(50,greatest(0,(c.targeting->>'holdout_percent')::int)) then 'holdout' else 'exposed' end
   from public.profiles p where private.is_lokli_customer_in_campaign_segment(p.id,c.audience_level,c.targeting)
   on conflict(campaign_id,user_id) do nothing;
   insert into public.user_notifications(recipient_user_id,notification_type,title,body,target_path,source_event_id)
   select p.id,'platform_campaign',c.name,coalesce(c.description,'A new Lokli campaign is available.'),v_path,c.id
   from public.profiles p
   join private.company_admin_campaign_audience_assignments a on a.campaign_id=c.id and a.user_id=p.id and a.audience_group='exposed'
   where private.is_lokli_customer_in_campaign_segment(p.id,c.audience_level,c.targeting)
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
