-- Promotion automation, in-app notification fanout and coupon reporting.
alter table private.company_admin_platform_campaigns add column if not exists activation_notified_at timestamptz;
alter table private.company_admin_campaign_events add column if not exists discount_spend_paise bigint not null default 0 check(discount_spend_paise>=0);
alter table private.lokli_platform_coupons add column if not exists campaign_id uuid references private.company_admin_platform_campaigns(id);

create or replace function public.get_lokli_company_admin_coupon_overview()
returns jsonb language plpgsql stable security definer set search_path=''
as $function$
declare v_actor uuid:=auth.uid();
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 if not exists(select 1 from private.company_admin_grants g where g.user_id=v_actor and g.grant_status='active' and g.revoked_at is null and (g.staff_role='super_admin' or g.permissions @> array['platform.read']::text[])) then raise exception 'Company Admin platform.read permission required' using errcode='42501'; end if;
 return coalesce((select jsonb_agg(to_jsonb(c)||jsonb_build_object(
  'redemptions',(select count(*) from private.lokli_coupon_redemptions r where r.coupon_id=c.id),
  'unique_customers',(select count(distinct r.customer_id) from private.lokli_coupon_redemptions r where r.coupon_id=c.id),
  'discount_spend_paise',(select coalesce(sum(r.discount_paise),0) from private.lokli_coupon_redemptions r where r.coupon_id=c.id),
  'attributed_revenue_paise',(select coalesce(sum(r.order_subtotal_paise-r.discount_paise),0) from private.lokli_coupon_redemptions r where r.coupon_id=c.id),
  'budget_remaining_paise',case when c.budget_paise is null then null else greatest(0,c.budget_paise-(select coalesce(sum(r.discount_paise),0) from private.lokli_coupon_redemptions r where r.coupon_id=c.id)) end
 ) order by c.created_at desc) from private.lokli_platform_coupons c),'[]'::jsonb);
end;
$function$;
revoke all on function public.get_lokli_company_admin_coupon_overview() from public,anon;
grant execute on function public.get_lokli_company_admin_coupon_overview() to authenticated;

create or replace function public.run_lokli_promotion_automation()
returns jsonb language plpgsql security definer set search_path=''
as $function$
declare v_actor uuid:=auth.uid(); v_started integer:=0; v_completed integer:=0; v_coupon_started integer:=0; v_coupon_expired integer:=0; v_notifications integer:=0; c record; v_path text;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 if not exists(select 1 from private.company_admin_grants g where g.user_id=v_actor and g.grant_status='active' and g.revoked_at is null and (g.staff_role='super_admin' or g.permissions @> array['platform.manage']::text[])) then raise exception 'Company Admin platform.manage permission required' using errcode='42501'; end if;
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
  get diagnostics v_notifications=row_count;
  update private.company_admin_platform_campaigns set activation_notified_at=now() where id=c.id;
 end loop;
 return jsonb_build_object('campaigns_activated',v_started,'campaigns_completed',v_completed,'coupons_activated',v_coupon_started,'coupons_expired',v_coupon_expired,'notifications_created',v_notifications);
end;
$function$;
revoke all on function public.run_lokli_promotion_automation() from public,anon;
grant execute on function public.run_lokli_promotion_automation() to authenticated;
