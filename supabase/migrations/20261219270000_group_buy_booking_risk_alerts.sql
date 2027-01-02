-- Flag unusually rapid retailer/customer group-buy booking activity for Admin review.
alter table private.lokli_coupon_risk_events add column if not exists actor_user_id uuid references auth.users(id);

create or replace function private.flag_lokli_group_buy_booking_velocity()
returns trigger language plpgsql security definer set search_path=''
as $function$
declare v_actor uuid;v_count bigint;v_detail jsonb;
begin
 if tg_table_name='market_group_buy_bookings' then
  v_actor:=new.customer_id;
  select count(*) into v_count from public.market_group_buy_bookings b where b.customer_id=v_actor and b.booked_at>=now()-interval '10 minutes';
  if v_count>=4 then
   insert into private.lokli_coupon_risk_events(customer_id,actor_user_id,risk_code,detail)
   values(v_actor,v_actor,'group_buy_booking_velocity',jsonb_build_object('booking_count_last_10_minutes',v_count,'campaign_id',new.campaign_id,'booking_id',new.id,'booking_type','retailer_customer_group_buy'));
  end if;
 else
  v_actor:=new.booked_by;
  select count(*) into v_count from public.supplier_group_buy_bookings b where b.booked_by=v_actor and b.booked_at>=now()-interval '10 minutes';
  if v_count>=4 then
   insert into private.lokli_coupon_risk_events(actor_user_id,risk_code,detail)
   values(v_actor,'group_buy_booking_velocity',jsonb_build_object('booking_count_last_10_minutes',v_count,'campaign_id',new.campaign_id,'booking_id',new.id,'retailer_organization_id',new.retailer_organization_id,'booking_type','supplier_retailer_group_buy'));
  end if;
 end if;
 return new;
end;
$function$;
revoke all on function private.flag_lokli_group_buy_booking_velocity() from public,anon,authenticated;
drop trigger if exists lokli_market_group_buy_booking_velocity_risk on public.market_group_buy_bookings;
create trigger lokli_market_group_buy_booking_velocity_risk after insert on public.market_group_buy_bookings for each row execute function private.flag_lokli_group_buy_booking_velocity();
drop trigger if exists lokli_supplier_group_buy_booking_velocity_risk on public.supplier_group_buy_bookings;
create trigger lokli_supplier_group_buy_booking_velocity_risk after insert on public.supplier_group_buy_bookings for each row execute function private.flag_lokli_group_buy_booking_velocity();

do $patch$
declare v_definition text;
begin
 v_definition:=pg_get_functiondef('public.get_lokli_company_admin_promotion_risk_overview()'::regprocedure);
 v_definition:=replace(v_definition,
  $$'high_coupon_velocity',(select count(*) from private.lokli_coupon_risk_events where risk_code='high_coupon_velocity'),$$,
  $$'high_coupon_velocity',(select count(*) from private.lokli_coupon_risk_events where risk_code='high_coupon_velocity'),
  'group_buy_booking_velocity',(select count(*) from private.lokli_coupon_risk_events where risk_code='group_buy_booking_velocity'),$$);
 v_definition:=replace(v_definition,
  $$'customer_id',r.customer_id,'risk_code'$$,
  $$'customer_id',r.customer_id,'actor_user_id',r.actor_user_id,'risk_code'$$);
 execute v_definition;
end;
$patch$;
