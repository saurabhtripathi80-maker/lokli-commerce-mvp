-- Phase 2 Admin Analytics: retention, category/brand sales, group-buy funnel,
-- supplier procurement performance and geographic demand. Read-only, permission-gated.
create or replace function public.get_lokli_company_admin_growth_analytics(p_period text default '30d')
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_days integer;
  v_start timestamptz;
  v_result jsonb;
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if p_period not in ('7d','30d','90d','12w','12m') then
    raise exception 'Unsupported reporting period' using errcode = '22023';
  end if;
  if not exists (
    select 1 from private.company_admin_grants g
    where g.user_id = v_actor and g.grant_status = 'active' and g.revoked_at is null
      and (g.staff_role = 'super_admin' or g.permissions @> array['platform.read']::text[])
  ) then
    raise exception 'Company Admin platform read permission required' using errcode = '42501';
  end if;

  v_days := case p_period when '7d' then 7 when '90d' then 90 when '12w' then 84 when '12m' then 365 else 30 end;
  v_start := case
    when p_period = '12w' then date_trunc('week', now()) - interval '11 weeks'
    when p_period = '12m' then date_trunc('month', now()) - interval '11 months'
    else date_trunc('day', now() - make_interval(days => v_days - 1))
  end;

  with valid_orders as (
    select o.id, o.customer_id, o.store_id, o.created_at, o.grand_total_paise,
           o.status, o.delivery_address_snapshot, o.accepted_at, o.delivered_at
    from public.store_orders o
    where o.created_at >= v_start and o.status <> 'cancelled'
  ),
  customer_frequency as (
    select customer_id, count(*)::int order_count
    from valid_orders where customer_id is not null
    group by customer_id
  ),
  category_sales as (
    select coalesce(pc.name, 'Uncategorised') label,
           count(distinct oi.store_order_id)::int order_count,
           coalesce(sum(oi.line_total_paise),0)::numeric / 100 sales_inr
    from public.store_order_items oi
    join valid_orders o on o.id = oi.store_order_id
    left join public.product_skus sk on sk.id = oi.sku_id
    left join public.products pr on pr.id = sk.product_id
    left join public.product_categories pc on pc.id = pr.category_id
    group by coalesce(pc.name, 'Uncategorised')
    order by sum(oi.line_total_paise) desc nulls last
    limit 10
  ),
  brand_sales as (
    select coalesce(nullif(btrim(oi.brand_name_snapshot),''), nullif(btrim(pr.brand_name),''), 'Unbranded') label,
           count(distinct oi.store_order_id)::int order_count,
           coalesce(sum(oi.line_total_paise),0)::numeric / 100 sales_inr
    from public.store_order_items oi
    join valid_orders o on o.id = oi.store_order_id
    left join public.product_skus sk on sk.id = oi.sku_id
    left join public.products pr on pr.id = sk.product_id
    group by coalesce(nullif(btrim(oi.brand_name_snapshot),''), nullif(btrim(pr.brand_name),''), 'Unbranded')
    order by sum(oi.line_total_paise) desc nulls last
    limit 10
  ),
  supplier_performance as (
    select po.supplier_organization_id,
           coalesce(max(org.name), max(po.supplier_name_snapshot), 'Supplier') supplier_name,
           count(*)::int purchase_order_count,
           coalesce(sum(po.grand_total_paise),0)::numeric / 100 purchase_value_inr
    from public.purchase_orders po
    left join public.organizations org on org.id = po.supplier_organization_id
    where po.created_at >= v_start
    group by po.supplier_organization_id
    order by sum(po.grand_total_paise) desc nulls last
    limit 10
  ),
  geo_demand as (
    select coalesce(nullif(btrim(o.delivery_address_snapshot->>'locality'), ''),
                    nullif(btrim(o.delivery_address_snapshot->>'area'), ''),
                    'Area not provided') locality,
           coalesce(nullif(btrim(o.delivery_address_snapshot->>'city'), ''),
                    nullif(btrim(o.delivery_address_snapshot->>'town'), ''),
                    'City not provided') city,
           count(*)::int order_count,
           coalesce(sum(o.grand_total_paise),0)::numeric / 100 gmv_inr
    from valid_orders o
    group by 1,2
    order by count(*) desc, sum(o.grand_total_paise) desc
    limit 10
  ),
  market_campaigns as (
    select count(*)::int campaign_count,
           count(*) filter (where lower(status) in ('active','published','running'))::int active_campaign_count
    from public.market_group_buy_campaigns
    where created_at >= v_start
  ),
  market_bookings as (
    select count(*)::int booking_count,
           count(*) filter (where store_order_id is not null or converted_at is not null)::int converted_count,
           count(*) filter (where cancelled_at is not null or lower(status) = 'cancelled')::int cancelled_count
    from public.market_group_buy_bookings
    where booked_at >= v_start
  ),
  supplier_campaigns as (
    select count(*)::int campaign_count,
           count(*) filter (where lower(status) in ('active','published','running'))::int active_campaign_count
    from public.supplier_group_buy_campaigns
    where created_at >= v_start
  ),
  supplier_bookings as (
    select count(*)::int booking_count,
           count(*) filter (where lower(status) in ('confirmed','accepted','converted','ordered','fulfilled'))::int progressed_count,
           count(*) filter (where lower(status) in ('cancelled','rejected'))::int cancelled_count
    from public.supplier_group_buy_bookings
    where booked_at >= v_start
  ),
  delivery_metrics as (
    select count(*) filter (where delivered_at is not null)::int delivered_orders,
           round((avg(extract(epoch from (delivered_at - accepted_at))/60)
             filter (where delivered_at is not null and accepted_at is not null and delivered_at >= accepted_at))::numeric, 1) average_fulfilment_minutes
    from valid_orders
  )
  select jsonb_build_object(
    'period', p_period,
    'generated_at', now(),
    'customer_retention', jsonb_build_object(
      'active_buyers', (select count(*)::int from customer_frequency),
      'repeat_buyers', (select count(*)::int from customer_frequency where order_count >= 2),
      'repeat_purchase_rate_pct', case when (select count(*) from customer_frequency) = 0 then 0
        else round(100.0 * (select count(*) from customer_frequency where order_count >= 2)
          / (select count(*) from customer_frequency), 1) end
    ),
    'category_sales', coalesce((select jsonb_agg(to_jsonb(category_sales)) from category_sales), '[]'::jsonb),
    'brand_sales', coalesce((select jsonb_agg(to_jsonb(brand_sales)) from brand_sales), '[]'::jsonb),
    'group_buy', jsonb_build_object(
      'retailer_campaigns', (select campaign_count from market_campaigns),
      'active_retailer_campaigns', (select active_campaign_count from market_campaigns),
      'retailer_bookings', (select booking_count from market_bookings),
      'retailer_converted_bookings', (select converted_count from market_bookings),
      'retailer_cancelled_bookings', (select cancelled_count from market_bookings),
      'retailer_conversion_rate_pct', case when (select booking_count from market_bookings) = 0 then 0
        else round(100.0 * (select converted_count from market_bookings) / (select booking_count from market_bookings), 1) end,
      'supplier_campaigns', (select campaign_count from supplier_campaigns),
      'active_supplier_campaigns', (select active_campaign_count from supplier_campaigns),
      'supplier_bookings', (select booking_count from supplier_bookings),
      'supplier_progressed_bookings', (select progressed_count from supplier_bookings),
      'supplier_cancelled_bookings', (select cancelled_count from supplier_bookings)
    ),
    'supplier_performance', coalesce((select jsonb_agg(to_jsonb(supplier_performance)) from supplier_performance), '[]'::jsonb),
    'geographic_demand', coalesce((select jsonb_agg(to_jsonb(geo_demand)) from geo_demand), '[]'::jsonb),
    'delivery', (select to_jsonb(delivery_metrics) from delivery_metrics)
  ) into v_result;

  return v_result;
end;
$function$;

revoke all on function public.get_lokli_company_admin_growth_analytics(text) from public, anon;
grant execute on function public.get_lokli_company_admin_growth_analytics(text) to authenticated;
