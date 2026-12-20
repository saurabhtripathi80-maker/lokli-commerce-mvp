-- Coupon preview must evaluate the same delivery address as final checkout.
create or replace function public.preview_lokli_platform_coupon(p_code text,p_address_id uuid)
returns jsonb language plpgsql security definer set search_path=''
as $function$
declare
 v_user uuid:=auth.uid(); v_coupon private.lokli_platform_coupons%rowtype; v_cart_subtotal bigint; v_count bigint; v_discount bigint; v_address public.customer_addresses%rowtype;
begin
 if v_user is null then raise exception 'Authentication required' using errcode='28000'; end if;
 if not exists(select 1 from public.profiles p where p.id=v_user and p.role::text='customer' and p.account_status::text='active') then raise exception 'Active customer account required'; end if;
 if p_code is null or btrim(p_code)='' then raise exception 'Enter a coupon code'; end if;
 select coalesce(sum(round(o.selling_price_paise*ci.quantity)::bigint),0) into v_cart_subtotal
 from public.carts c join public.cart_items ci on ci.cart_id=c.id join public.store_product_offers o on o.id=ci.offer_id
 where c.customer_id=v_user and c.status='active';
 select * into v_coupon from private.lokli_platform_coupons where code=upper(btrim(p_code)) for share;
 if not found or v_coupon.status<>'active' or now()<v_coupon.starts_at or now()>=v_coupon.ends_at then raise exception 'Coupon is not active or has expired'; end if;
 if v_coupon.campaign_id is not null and not exists(select 1 from private.company_admin_campaign_audience_assignments a where a.campaign_id=v_coupon.campaign_id and a.user_id=v_user and a.audience_group='exposed') then raise exception 'Coupon is not available to this customer'; end if;
 if v_cart_subtotal<v_coupon.minimum_order_paise then raise exception 'Minimum order value for this coupon is not met'; end if;
 select count(*) into v_count from private.lokli_coupon_redemptions where coupon_id=v_coupon.id and customer_id=v_user;
 if v_count>=v_coupon.max_per_customer then raise exception 'You have reached this coupon redemption limit'; end if;
 if v_coupon.max_redemptions is not null and (select count(*) from private.lokli_coupon_redemptions where coupon_id=v_coupon.id)>=v_coupon.max_redemptions then raise exception 'Coupon redemption limit has been reached'; end if;
 if v_coupon.budget_paise is not null and (select coalesce(sum(discount_paise),0) from private.lokli_coupon_redemptions where coupon_id=v_coupon.id)>=v_coupon.budget_paise then raise exception 'Coupon budget has been exhausted'; end if;
 if v_coupon.audience_level='new_customers' and exists(select 1 from public.checkout_groups where customer_id=v_user and status='placed') then raise exception 'This coupon is for new customers'; end if;
 if v_coupon.audience_level in ('area','state') then
  if p_address_id is null then raise exception 'Select a delivery address before applying this coupon'; end if;
  select * into v_address from public.customer_addresses where id=p_address_id and user_id=v_user;
  if not found then raise exception 'Selected delivery address was not found for this customer'; end if;
  if v_coupon.audience_level='area' and lower(coalesce(v_address.locality,''))<>lower(coalesce(v_coupon.targeting->>'area','')) then raise exception 'Coupon is not available in your selected delivery area'; end if;
  if v_coupon.audience_level='state' and lower(coalesce(v_address.state,''))<>lower(coalesce(v_coupon.targeting->>'state','')) then raise exception 'Coupon is not available in your selected delivery state'; end if;
 end if;
 v_discount:=case when v_coupon.discount_type='percentage' then round(v_cart_subtotal*v_coupon.discount_value/100)::bigint else round(v_coupon.discount_value*100)::bigint end;
 if v_coupon.max_discount_paise is not null then v_discount:=least(v_discount,v_coupon.max_discount_paise); end if;
 v_discount:=least(v_discount,v_cart_subtotal);
 if v_coupon.budget_paise is not null and (select coalesce(sum(discount_paise),0) from private.lokli_coupon_redemptions where coupon_id=v_coupon.id)+v_discount>v_coupon.budget_paise then raise exception 'Coupon budget has been exhausted'; end if;
 if v_coupon.campaign_id is not null and exists(select 1 from private.company_admin_platform_campaigns c where c.id=v_coupon.campaign_id and c.budget_paise is not null and (select coalesce(sum(e.discount_spend_paise),0) from private.company_admin_campaign_events e where e.campaign_id=c.id)+v_discount>c.budget_paise) then raise exception 'Platform campaign subsidy budget has been exhausted'; end if;
 return jsonb_build_object('coupon_id',v_coupon.id,'campaign_id',v_coupon.campaign_id,'code',v_coupon.code,'title',v_coupon.title,'subtotal_paise',v_cart_subtotal,'discount_paise',v_discount,'payable_paise',v_cart_subtotal-v_discount);
end;
$function$;
revoke all on function public.preview_lokli_platform_coupon(text,uuid) from public,anon;
grant execute on function public.preview_lokli_platform_coupon(text,uuid) to authenticated;
