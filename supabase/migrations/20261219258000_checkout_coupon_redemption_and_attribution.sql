-- Apply platform coupons atomically during the existing idempotent COD checkout.
alter table public.checkout_groups add column if not exists campaign_id uuid references private.company_admin_platform_campaigns(id);
create table if not exists private.lokli_coupon_risk_events(
 id uuid primary key default gen_random_uuid(),
 coupon_id uuid references private.lokli_platform_coupons(id),
 customer_id uuid references auth.users(id),
 checkout_group_id uuid references public.checkout_groups(id),
 risk_code text not null,
 detail jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now()
);
create index if not exists lokli_coupon_risk_events_customer_idx on private.lokli_coupon_risk_events(customer_id,created_at desc);
revoke all on private.lokli_coupon_risk_events from public,anon,authenticated;

create or replace function public.track_lokli_platform_campaign_event(p_campaign_id uuid,p_event_type text)
returns void language plpgsql security definer set search_path=''
as $function$
declare v_user uuid:=auth.uid(); v_campaign private.company_admin_platform_campaigns%rowtype;
begin
 if v_user is null then raise exception 'Authentication required' using errcode='28000'; end if;
 if p_event_type not in ('impression','click','dismiss') then raise exception 'Unsupported campaign event'; end if;
 select * into v_campaign from private.company_admin_platform_campaigns where id=p_campaign_id for share;
 if not found or v_campaign.status<>'active' or now()<v_campaign.starts_at or now()>=v_campaign.ends_at then raise exception 'Campaign is not active'; end if;
 insert into private.company_admin_campaign_events(campaign_id,user_id,event_type) values(p_campaign_id,v_user,p_event_type)
 on conflict do nothing;
end;
$function$;
revoke all on function public.track_lokli_platform_campaign_event(uuid,text) from public,anon;
grant execute on function public.track_lokli_platform_campaign_event(uuid,text) to authenticated;

create or replace function public.place_lokli_checkout_with_coupon(
 p_address_id uuid,p_customer_note text,p_payment_method text,p_request_id uuid,p_coupon_code text default null,p_campaign_id uuid default null
) returns jsonb language plpgsql security definer set search_path=''
as $function$
declare
 v_user uuid:=auth.uid(); v_result jsonb; v_checkout_id uuid; v_coupon private.lokli_platform_coupons%rowtype;
 v_subtotal bigint; v_discount bigint; v_remaining bigint; v_order record; v_line record; v_alloc bigint;
 v_line_net bigint; v_line_tax bigint; v_order_tax bigint; v_total_tax bigint:=0; v_count bigint; v_address public.customer_addresses%rowtype;
begin
 if v_user is null then raise exception 'Authentication required' using errcode='28000'; end if;
 v_result:=public.place_lokli_checkout_v2(p_address_id,p_customer_note,p_payment_method,p_request_id);
 v_checkout_id:=(v_result->>'checkout_group_id')::uuid;
 if p_campaign_id is not null then
  if not exists(select 1 from private.company_admin_platform_campaigns c where c.id=p_campaign_id and c.status='active' and now()>=c.starts_at and now()<c.ends_at) then raise exception 'Platform campaign is not active'; end if;
  update public.checkout_groups set campaign_id=p_campaign_id where id=v_checkout_id and customer_id=v_user and campaign_id is null;
  if not exists(select 1 from private.company_admin_campaign_events e where e.campaign_id=p_campaign_id and e.user_id=v_user and e.event_type='conversion' and e.checkout_group_id=v_checkout_id) then
   insert into private.company_admin_campaign_events(campaign_id,user_id,event_type,checkout_group_id,attributed_revenue_paise)
   values(p_campaign_id,v_user,'conversion',v_checkout_id,coalesce((v_result->>'grand_total_paise')::bigint,0)) on conflict do nothing;
  end if;
 end if;
 if p_coupon_code is null or btrim(p_coupon_code)='' then return v_result; end if;
 if exists(select 1 from private.lokli_coupon_redemptions where checkout_group_id=v_checkout_id) then
  if exists(select 1 from private.lokli_coupon_redemptions r join private.lokli_platform_coupons c on c.id=r.coupon_id where r.checkout_group_id=v_checkout_id and c.code=upper(btrim(p_coupon_code))) then return v_result; end if;
  raise exception 'This checkout already has a different coupon applied';
 end if;
 select * into v_coupon from private.lokli_platform_coupons where code=upper(btrim(p_coupon_code)) for update;
 if not found or v_coupon.status<>'active' or now()<v_coupon.starts_at or now()>=v_coupon.ends_at then raise exception 'Coupon is not active or has expired'; end if;
 select item_subtotal_paise into v_subtotal from public.checkout_groups where id=v_checkout_id and customer_id=v_user for update;
 if v_subtotal<v_coupon.minimum_order_paise then raise exception 'Minimum order value for this coupon is not met'; end if;
 select count(*) into v_count from private.lokli_coupon_redemptions where coupon_id=v_coupon.id and customer_id=v_user;
 if v_count>=v_coupon.max_per_customer then
  insert into private.lokli_coupon_risk_events(coupon_id,customer_id,checkout_group_id,risk_code,detail) values(v_coupon.id,v_user,v_checkout_id,'per_customer_limit_exceeded',jsonb_build_object('attempted_code',v_coupon.code));
  raise exception 'You have reached this coupon redemption limit';
 end if;
 if v_coupon.max_redemptions is not null and (select count(*) from private.lokli_coupon_redemptions where coupon_id=v_coupon.id)>=v_coupon.max_redemptions then raise exception 'Coupon redemption limit has been reached'; end if;
 if v_coupon.audience_level='new_customers' and exists(select 1 from public.checkout_groups where customer_id=v_user and status='placed' and id<>v_checkout_id) then raise exception 'This coupon is for new customers'; end if;
 if v_coupon.audience_level in ('area','state') then
  select * into v_address from public.customer_addresses where user_id=v_user order by is_default desc,created_at desc limit 1;
  if v_coupon.audience_level='area' and lower(coalesce(v_address.locality,''))<>lower(coalesce(v_coupon.targeting->>'area','')) then raise exception 'Coupon is not available in your area'; end if;
  if v_coupon.audience_level='state' and lower(coalesce(v_address.state,''))<>lower(coalesce(v_coupon.targeting->>'state','')) then raise exception 'Coupon is not available in your state'; end if;
 end if;
 v_discount:=case when v_coupon.discount_type='percentage' then round(v_subtotal*v_coupon.discount_value/100)::bigint else round(v_coupon.discount_value*100)::bigint end;
 if v_coupon.max_discount_paise is not null then v_discount:=least(v_discount,v_coupon.max_discount_paise); end if;
 v_discount:=least(v_discount,v_subtotal);
 if v_coupon.budget_paise is not null and (select coalesce(sum(discount_paise),0) from private.lokli_coupon_redemptions where coupon_id=v_coupon.id)+v_discount>v_coupon.budget_paise then raise exception 'Coupon budget has been exhausted'; end if;
 v_remaining:=v_discount;
 for v_order in select id,item_subtotal_paise from public.store_orders where checkout_group_id=v_checkout_id order by id for update loop
  v_order_tax:=0;
  for v_line in select id,line_total_paise,gst_rate_snapshot from public.store_order_items where store_order_id=v_order.id order by id for update loop
   if v_order.id=(select so.id from public.store_orders so where so.checkout_group_id=v_checkout_id order by so.id desc limit 1)
      and v_line.id=(select li.id from public.store_order_items li join public.store_orders so on so.id=li.store_order_id where so.checkout_group_id=v_checkout_id order by so.id desc,li.id desc limit 1) then
    v_alloc:=v_remaining;
   else
    v_alloc:=least(v_remaining,round(v_line.line_total_paise::numeric*v_discount/nullif(v_subtotal,0))::bigint);
   end if;
   v_alloc:=least(v_alloc,v_line.line_total_paise); v_remaining:=v_remaining-v_alloc;
   v_line_net:=v_line.line_total_paise-v_alloc;
   v_line_tax:=case when coalesce(v_line.gst_rate_snapshot,0)>0 then round(v_line_net-(v_line_net/(1+v_line.gst_rate_snapshot/100)))::bigint else 0 end;
   update public.store_order_items set discount_paise=discount_paise+v_alloc,tax_paise=v_line_tax,line_total_paise=v_line_net where id=v_line.id;
   v_order_tax:=v_order_tax+v_line_tax;
  end loop;
  update public.store_orders set discount_total_paise=(select coalesce(sum(discount_paise),0) from public.store_order_items where store_order_id=v_order.id),tax_total_paise=v_order_tax,grand_total_paise=item_subtotal_paise-(select coalesce(sum(discount_paise),0) from public.store_order_items where store_order_id=v_order.id)+delivery_fee_paise where id=v_order.id;
  v_total_tax:=v_total_tax+v_order_tax;
 end loop;
 if v_remaining>0 then raise exception 'Coupon allocation could not be completed'; end if;
 update public.checkout_groups set coupon_id=v_coupon.id,coupon_code=v_coupon.code,discount_total_paise=v_discount,tax_total_paise=v_total_tax,grand_total_paise=item_subtotal_paise-v_discount+delivery_total_paise where id=v_checkout_id;
 insert into private.lokli_coupon_redemptions(coupon_id,customer_id,checkout_group_id,order_subtotal_paise,discount_paise) values(v_coupon.id,v_user,v_checkout_id,v_subtotal,v_discount);
 if p_campaign_id is not null then update private.company_admin_campaign_events set attributed_revenue_paise=greatest(0,v_subtotal-v_discount) where campaign_id=p_campaign_id and user_id=v_user and event_type='conversion' and checkout_group_id=v_checkout_id; end if;
 return v_result||jsonb_build_object('coupon_code',v_coupon.code,'coupon_discount_paise',v_discount,'grand_total_paise',v_subtotal-v_discount,'coupon_applied',true);
end;
$function$;
revoke all on function public.place_lokli_checkout_with_coupon(uuid,text,text,uuid,text,uuid) from public,anon;
grant execute on function public.place_lokli_checkout_with_coupon(uuid,text,text,uuid,text,uuid) to authenticated;
