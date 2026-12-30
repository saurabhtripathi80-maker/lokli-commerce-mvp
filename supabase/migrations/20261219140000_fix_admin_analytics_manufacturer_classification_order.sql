-- Keep manufacturer classification corrections after all prior analytics/KPI migrations.
create or replace function public.get_lokli_company_admin_dashboard_analytics(p_period text default '30d')
returns jsonb language plpgsql stable security definer set search_path = ''
as $function$
declare v_actor uuid:=auth.uid(); v_days integer; v_grain text; v_step interval; v_start timestamptz; v_result jsonb;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
  if p_period not in ('7d','30d','90d','12w','12m') then raise exception 'Unsupported reporting period' using errcode='22023'; end if;
  if not exists(select 1 from private.company_admin_grants g where g.user_id=v_actor and g.grant_status='active' and g.revoked_at is null and (g.staff_role='super_admin' or g.permissions @> array['platform.read']::text[])) then raise exception 'Company Admin platform read permission required' using errcode='42501'; end if;
  v_days:=case p_period when '7d' then 7 when '90d' then 90 when '12w' then 84 when '12m' then 365 else 30 end;
  v_grain:=case when p_period='12m' then 'month' when p_period='12w' then 'week' else 'day' end;
  v_step:=case when p_period='12m' then interval '1 month' when p_period='12w' then interval '1 week' else interval '1 day' end;
  v_start:=case when p_period='12w' then date_trunc('week',now())-interval '11 weeks' when p_period='12m' then date_trunc('month',now())-interval '11 months' else date_trunc(v_grain,now()-make_interval(days=>v_days-1)) end;
  with order_sales as (
    select o.id,o.store_id,o.created_at,o.grand_total_paise,o.status,o.payment_status from public.store_orders o where o.status<>'cancelled'
    union all select p.id,p.store_id,p.created_at,p.grand_total_paise,p.status,'paid'::text from public.pos_sales p where p.source_store_order_id is null and p.status not in ('void','cancelled')
  ), trend as (
    select gs.bucket,(select count(*)::int from order_sales os where os.created_at>=gs.bucket and os.created_at<gs.bucket+v_step) orders,
      (select coalesce(sum(os.grand_total_paise),0)::numeric/100 from order_sales os where os.created_at>=gs.bucket and os.created_at<gs.bucket+v_step) gmv_inr,
      (select count(*)::int from public.profiles pr where pr.role::text='customer' and pr.created_at>=gs.bucket and pr.created_at<gs.bucket+v_step) new_customers
    from generate_series(v_start,date_trunc(v_grain,now()),v_step) gs(bucket)
  ), payment_breakdown as (
    select coalesce(o.payment_status,'unknown') status,count(*)::int order_count,coalesce(sum(o.grand_total_paise),0)::numeric/100 amount_inr
    from public.store_orders o where o.created_at>=v_start and o.status<>'cancelled' group by coalesce(o.payment_status,'unknown')
  ), store_performance as (
    select s.id store_id,s.name store_name,org.name retailer_name,count(os.id)::int order_count,coalesce(sum(os.grand_total_paise),0)::numeric/100 gmv_inr
    from public.stores s left join public.organizations org on org.id=s.organization_id
    left join order_sales os on os.store_id=s.id and os.created_at>=v_start
    group by s.id,s.name,org.name having count(os.id)>0 order by sum(coalesce(os.grand_total_paise,0)) desc limit 10
  )
  select jsonb_build_object('period',p_period,'generated_at',now(),'summary',jsonb_build_object(
    'customers',(select count(*)::int from public.profiles where role::text='customer'),
    'retailers',(select count(*)::int from public.organizations where lower(organization_type) in ('retailer','mart')),
    'suppliers',(select count(*)::int from public.organizations o where lower(o.organization_type)='supplier' and not exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=o.id)),
    'manufacturers',(select count(*)::int from private.manufacturer_profiles),
    'products',(select count(*)::int from public.products),'stores',(select count(*)::int from public.stores),
    'active_stores',(select count(*)::int from public.stores where lower(status)='active'),
    'orders',(select count(*)::int from order_sales where created_at>=v_start),
    'gmv_inr',(select coalesce(sum(grand_total_paise),0)::numeric/100 from order_sales where created_at>=v_start),
    'paid_order_value_inr',(select coalesce(sum(grand_total_paise),0)::numeric/100 from public.store_orders where created_at>=v_start and lower(coalesce(payment_status,'')) in ('paid','captured','succeeded') and status<>'cancelled'),
    'pos_collected_inr',(select coalesce(sum(amount_paise),0)::numeric/100 from public.pos_payments where created_at>=v_start)),
    'trends',coalesce((select jsonb_agg(jsonb_build_object('bucket',bucket,'orders',orders,'gmv_inr',gmv_inr,'new_customers',new_customers) order by bucket) from trend),'[]'::jsonb),
    'payment_status',coalesce((select jsonb_agg(to_jsonb(payment_breakdown) order by status) from payment_breakdown),'[]'::jsonb),
    'payment_reconciliation',(select jsonb_build_object('pos_sales_count',count(*)::int,'pos_sales_total_inr',coalesce(sum(ps.grand_total_paise),0)::numeric/100,
      'pos_payments_total_inr',coalesce(sum(coalesce(pp.paid_paise,0)),0)::numeric/100,
      'pos_outstanding_inr',coalesce(sum(greatest(ps.grand_total_paise-coalesce(pp.paid_paise,0),0)),0)::numeric/100,
      'pos_overpaid_inr',coalesce(sum(greatest(coalesce(pp.paid_paise,0)-ps.grand_total_paise,0)),0)::numeric/100,
      'pos_sales_without_payment',count(*) filter(where coalesce(pp.paid_paise,0)=0)::int)
      from public.pos_sales ps left join (select sale_id,sum(amount_paise) paid_paise from public.pos_payments group by sale_id) pp on pp.sale_id=ps.id
      where ps.created_at>=v_start and ps.source_store_order_id is null and ps.status not in ('void','cancelled')),
    'store_performance',coalesce((select jsonb_agg(to_jsonb(store_performance) order by gmv_inr desc) from store_performance),'[]'::jsonb),
    'operational',jsonb_build_object('open_disputes',(select count(*)::int from private.platform_disputes where status not in ('resolved','closed')),
      'pending_suppliers',(select count(*)::int from public.organizations o where lower(o.organization_type)='supplier' and lower(o.status) in ('pending','review') and not exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=o.id)),
      'open_orders',(select count(*)::int from public.store_orders where status not in ('delivered','cancelled','closed')))) into v_result;
  return v_result;
end;
$function$;
revoke all on function public.get_lokli_company_admin_dashboard_analytics(text) from public,anon;
grant execute on function public.get_lokli_company_admin_dashboard_analytics(text) to authenticated;

create or replace function public.get_lokli_company_kpi_actuals()
returns table(metric_key text, display_name text, period text, target_value numeric, target_unit text, actual_value numeric, actual_unit text, source_status text, period_start timestamptz, period_end timestamptz)
language plpgsql stable security definer set search_path = ''
as $function$
declare v_actor uuid:=auth.uid();
begin
  if v_actor is null or not exists(select 1 from private.company_admin_grants g where g.user_id=v_actor and g.grant_status='active' and g.revoked_at is null and (g.staff_role='super_admin' or g.permissions && array['kpi.read','kpi.manage']::text[])) then raise exception 'Company KPI read permission required' using errcode='42501'; end if;
  return query
  with target_windows as (
    select k.metric_key,k.display_name,k.period,k.target_value,k.unit,
      case k.period when 'daily' then date_trunc('day',now()) when 'weekly' then date_trunc('week',now()) when 'monthly' then date_trunc('month',now()) when 'quarterly' then date_trunc('quarter',now()) when 'yearly' then date_trunc('year',now()) end window_start,
      now() window_end from private.company_kpi_targets k where k.is_active
  )
  select w.metric_key,w.display_name,w.period,w.target_value,w.unit,
    case w.metric_key
      when 'orders.count' then (select count(*)::numeric from (select o.id from public.store_orders o where o.created_at>=w.window_start and o.created_at<w.window_end and o.status<>'cancelled' union all select ps.id from public.pos_sales ps where ps.created_at>=w.window_start and ps.created_at<w.window_end and ps.source_store_order_id is null and ps.status not in ('void','cancelled')) sales)
      when 'gmv.inr' then (select coalesce(sum(sales.amount_paise),0)::numeric/100 from (select o.grand_total_paise amount_paise from public.store_orders o where o.created_at>=w.window_start and o.created_at<w.window_end and o.status<>'cancelled' union all select ps.grand_total_paise from public.pos_sales ps where ps.created_at>=w.window_start and ps.created_at<w.window_end and ps.source_store_order_id is null and ps.status not in ('void','cancelled')) sales)
      when 'customers.active' then (select count(distinct o.customer_id)::numeric from public.store_orders o where o.created_at>=w.window_start and o.created_at<w.window_end and o.status<>'cancelled')
      when 'retailers.active' then (select count(*)::numeric from public.organizations o where lower(o.organization_type) in ('retailer','mart') and lower(o.status)='active')
      when 'suppliers.active' then (select count(*)::numeric from public.organizations o where lower(o.organization_type)='supplier' and lower(o.status)='active' and not exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=o.id))
      when 'manufacturers.active' then (select count(*)::numeric from private.manufacturer_profiles mp join public.organizations o on o.id=mp.organization_id where lower(o.status)='active' and mp.onboarding_status='approved')
      when 'disputes.open' then (select count(*)::numeric from private.platform_disputes d where d.status in ('open','under_review','awaiting_response'))
      when 'disputes.resolved' then (select count(*)::numeric from private.platform_disputes d where d.status='resolved' and d.resolved_at>=w.window_start and d.resolved_at<w.window_end)
      when 'orders.delivered' then (select count(*)::numeric from public.store_orders o where o.status='delivered' and o.delivered_at>=w.window_start and o.delivered_at<w.window_end)
      when 'orders.cancelled' then (select count(*)::numeric from public.store_orders o where o.status='cancelled' and o.cancelled_at>=w.window_start and o.cancelled_at<w.window_end)
      else null::numeric end actual_value,
    case when w.metric_key='gmv.inr' then 'INR' when w.metric_key='orders.count' then 'orders' when w.metric_key='customers.active' then 'customers' when w.metric_key='retailers.active' then 'retailers' when w.metric_key='suppliers.active' then 'suppliers' when w.metric_key='manufacturers.active' then 'manufacturers' when w.metric_key in ('disputes.open','disputes.resolved') then 'cases' when w.metric_key in ('orders.delivered','orders.cancelled') then 'orders' else null end actual_unit,
    case when w.metric_key in ('orders.count','gmv.inr','customers.active','retailers.active','suppliers.active','manufacturers.active','disputes.open','disputes.resolved','orders.delivered','orders.cancelled') then 'live' else 'not_supported' end source_status,
    w.window_start,w.window_end from target_windows w order by w.display_name;
end;
$function$;
revoke all on function public.get_lokli_company_kpi_actuals() from public,anon;
grant execute on function public.get_lokli_company_kpi_actuals() to authenticated;
