-- Read-only, permission-checked promotion oversight across existing live promotion sources.
create or replace function public.get_lokli_company_admin_promotion_overview()
returns jsonb language plpgsql stable security definer set search_path=''
as $function$
declare v_actor uuid:=auth.uid(); v_result jsonb;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 if not exists(select 1 from private.company_admin_grants g where g.user_id=v_actor and g.grant_status='active' and g.revoked_at is null and (g.staff_role='super_admin' or g.permissions @> array['platform.read']::text[])) then
  raise exception 'Company Admin platform read permission required' using errcode='42501';
 end if;
 select jsonb_build_object(
  'summary',jsonb_build_object(
   'retailer_group_buy_count',(select count(*)::int from public.market_group_buy_campaigns),
   'supplier_group_buy_count',(select count(*)::int from public.supplier_group_buy_campaigns),
   'manufacturer_offer_count',(select count(*)::int from private.manufacturer_offers),
   'store_product_offer_count',(select count(*)::int from public.store_product_offers),
   'active_campaign_count',(select count(*)::int from public.market_group_buy_campaigns where status='active')+(select count(*)::int from public.supplier_group_buy_campaigns where status='active'),
   'retailer_booking_count',(select count(*)::int from public.market_group_buy_bookings),
   'retailer_converted_booking_count',(select count(*)::int from public.market_group_buy_bookings where status in ('converted','completed') or converted_at is not null),
   'supplier_booking_count',(select count(*)::int from public.supplier_group_buy_bookings)
  ),
  'retailer_group_buys',coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (
   select c.id,c.title,c.status,c.starts_at,c.ends_at,c.created_at,s.name as store_name,o.name as retailer_name,
    (select count(*)::int from public.market_group_buy_bookings b where b.campaign_id=c.id) as booking_count,
    (select count(*)::int from public.market_group_buy_bookings b where b.campaign_id=c.id and (b.status in ('converted','completed') or b.converted_at is not null)) as converted_count,
    (select count(*)::int from public.market_group_buy_bookings b where b.campaign_id=c.id and b.status='cancelled') as cancelled_count,
    (select count(*)::int from public.market_group_buy_items i where i.campaign_id=c.id) as item_count,
    pc.budget_paise,pc.max_redemptions,pc.max_per_participant,pc.eligibility_mode,pc.allowed_participant_ids
   from public.market_group_buy_campaigns c join public.stores s on s.id=c.store_id left join public.organizations o on o.id=s.organization_id
   left join private.company_admin_promotion_controls pc on pc.promotion_type='retailer_group_buy' and pc.promotion_id=c.id
   order by c.created_at desc limit 100
  ) x),'[]'::jsonb),
  'supplier_group_buys',coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (
   select c.id,c.title,c.status,c.starts_at,c.ends_at,c.created_at,c.supplier_name,o.name as supplier_organization_name,
    (select count(*)::int from public.supplier_group_buy_bookings b where b.campaign_id=c.id) as booking_count,
    (select count(*)::int from public.supplier_group_buy_items i where i.campaign_id=c.id) as item_count,
    pc.budget_paise,pc.max_redemptions,pc.max_per_participant,pc.eligibility_mode,pc.allowed_participant_ids
   from public.supplier_group_buy_campaigns c left join public.organizations o on o.id=c.supplier_organization_id
   left join private.company_admin_promotion_controls pc on pc.promotion_type='supplier_group_buy' and pc.promotion_id=c.id
   order by c.created_at desc limit 100
  ) x),'[]'::jsonb),
  'manufacturer_offers',coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (
   select m.id,m.title,m.discount_type,m.discount_value,m.minimum_order_value_paise,m.status,m.starts_at,m.ends_at,m.created_at,o.name as manufacturer_name
   from private.manufacturer_offers m join private.manufacturer_profiles p on p.organization_id=m.manufacturer_organization_id join public.organizations o on o.id=p.organization_id
   order by m.created_at desc limit 100
  ) x),'[]'::jsonb),
  'store_product_offers',coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (
   select off.id,off.status,off.available_for_sale,off.selling_price_paise,off.created_at,s.name as store_name,p.title as product_name,ps.sku_code
   from public.store_product_offers off join public.stores s on s.id=off.store_id join public.product_skus ps on ps.id=off.sku_id join public.products p on p.id=ps.product_id
   order by off.created_at desc limit 100
  ) x),'[]'::jsonb)
 ) into v_result;
 return v_result;
end;$function$;
revoke all on function public.get_lokli_company_admin_promotion_overview() from public,anon;
grant execute on function public.get_lokli_company_admin_promotion_overview() to authenticated;
