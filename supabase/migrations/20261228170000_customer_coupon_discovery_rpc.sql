-- Customer-safe discovery for active platform coupons. Coupon validation and redemption remain server-side.
create or replace function public.get_lokli_customer_available_coupons(p_address_id uuid default null)
returns table(
 coupon_id uuid,
 code text,
 title text,
 description text,
 discount_type text,
 discount_value numeric,
 max_discount_paise bigint,
 minimum_order_paise bigint,
 ends_at timestamptz,
 campaign_id uuid
)
language plpgsql
stable
security definer
set search_path=''
as $function$
declare
 v_user uuid:=auth.uid();
 v_address public.customer_addresses%rowtype;
begin
 if v_user is null then
  raise exception 'Authentication required' using errcode='28000';
 end if;
 if not exists(
  select 1 from public.profiles p
  where p.id=v_user and p.role::text='customer' and p.account_status::text='active'
 ) then
  raise exception 'Active customer account required' using errcode='42501';
 end if;
 if p_address_id is not null then
  select * into v_address from public.customer_addresses a
  where a.id=p_address_id and a.user_id=v_user;
  if not found then
   raise exception 'Selected delivery address was not found for this customer' using errcode='22023';
  end if;
 end if;
 return query
 select c.id,c.code,c.title,c.description,c.discount_type,c.discount_value,
        c.max_discount_paise,c.minimum_order_paise,c.ends_at,c.campaign_id
 from private.lokli_platform_coupons c
 where c.status='active'
   and now()>=c.starts_at and now()<c.ends_at
   and (
     c.audience_level='all_customers'
     or (c.audience_level='new_customers' and not exists(
       select 1 from public.checkout_groups g where g.customer_id=v_user and g.status='placed'
     ))
     or (c.audience_level='area' and p_address_id is not null
       and lower(coalesce(v_address.locality,''))=lower(coalesce(c.targeting->>'area','')))
     or (c.audience_level='state' and p_address_id is not null
       and lower(coalesce(v_address.state,''))=lower(coalesce(c.targeting->>'state','')))
   )
   and (
     c.campaign_id is null
     or exists(
       select 1 from private.company_admin_campaign_audience_assignments a
       where a.campaign_id=c.campaign_id and a.user_id=v_user and a.audience_group='exposed'
     )
   )
   and (c.max_redemptions is null or (
     select count(*) from private.lokli_coupon_redemptions r where r.coupon_id=c.id
   )<c.max_redemptions)
   and (
     select count(*) from private.lokli_coupon_redemptions r
     where r.coupon_id=c.id and r.customer_id=v_user
   )<c.max_per_customer
   and (c.budget_paise is null or (
     select coalesce(sum(r.discount_paise),0) from private.lokli_coupon_redemptions r where r.coupon_id=c.id
   )<c.budget_paise)
 order by c.ends_at asc,c.created_at desc;
end;
$function$;

revoke all on function public.get_lokli_customer_available_coupons(uuid) from public,anon;
grant execute on function public.get_lokli_customer_available_coupons(uuid) to authenticated;
