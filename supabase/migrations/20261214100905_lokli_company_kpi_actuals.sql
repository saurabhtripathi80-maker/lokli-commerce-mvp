-- Source-backed actual values for Company Central Admin KPI targets.

create or replace function public.get_lokli_company_kpi_actuals()
returns table (
  metric_key text,
  display_name text,
  period text,
  target_value numeric,
  target_unit text,
  actual_value numeric,
  actual_unit text,
  source_status text,
  period_start timestamptz,
  period_end timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
begin
  if v_actor is null or not exists (
    select 1 from private.company_admin_grants g
    where g.user_id=v_actor and g.grant_status='active' and g.revoked_at is null
      and (g.staff_role='super_admin' or g.permissions && array['kpi.read','kpi.manage']::text[])
  ) then
    raise exception 'Company KPI read permission required' using errcode = '42501';
  end if;

  return query
  with target_windows as (
    select
      k.metric_key,
      k.display_name,
      k.period,
      k.target_value,
      k.unit,
      case k.period
        when 'daily' then date_trunc('day',now())
        when 'weekly' then date_trunc('week',now())
        when 'monthly' then date_trunc('month',now())
        when 'quarterly' then date_trunc('quarter',now())
        when 'yearly' then date_trunc('year',now())
      end as window_start,
      now() as window_end
    from private.company_kpi_targets k
    where k.is_active
  )
  select
    w.metric_key,
    w.display_name,
    w.period,
    w.target_value,
    w.unit,
    case w.metric_key
      when 'orders.count' then (
        select count(*)::numeric
        from public.store_orders o
        where o.created_at>=w.window_start and o.created_at<w.window_end
          and o.status<>'cancelled'
      )
      when 'gmv.inr' then (
        select coalesce(sum(o.grand_total_paise),0)::numeric / 100
        from public.store_orders o
        where o.created_at>=w.window_start and o.created_at<w.window_end
          and o.status<>'cancelled'
      )
      when 'customers.active' then (
        select count(distinct o.customer_id)::numeric
        from public.store_orders o
        where o.created_at>=w.window_start and o.created_at<w.window_end
          and o.status<>'cancelled'
      )
      when 'retailers.active' then (
        select count(*)::numeric from public.organizations o
        where o.organization_type='retailer' and o.status='active'
      )
      when 'suppliers.active' then (
        select count(*)::numeric from public.organizations o
        where o.organization_type='supplier' and o.status='active'
      )
      when 'disputes.open' then (
        select count(*)::numeric from private.platform_disputes d
        where d.status in ('open','under_review','awaiting_response')
      )
      when 'disputes.resolved' then (
        select count(*)::numeric from private.platform_disputes d
        where d.status='resolved' and d.resolved_at>=w.window_start and d.resolved_at<w.window_end
      )
      when 'orders.delivered' then (
        select count(*)::numeric from public.store_orders o
        where o.status='delivered' and o.delivered_at>=w.window_start and o.delivered_at<w.window_end
      )
      when 'orders.cancelled' then (
        select count(*)::numeric from public.store_orders o
        where o.status='cancelled' and o.cancelled_at>=w.window_start and o.cancelled_at<w.window_end
      )
      else null::numeric
    end as actual_value,
    case
      when w.metric_key='gmv.inr' then 'INR'
      when w.metric_key='orders.count' then 'orders'
      when w.metric_key='customers.active' then 'customers'
      when w.metric_key='retailers.active' then 'retailers'
      when w.metric_key='suppliers.active' then 'suppliers'
      when w.metric_key in ('disputes.open','disputes.resolved') then 'cases'
      when w.metric_key in ('orders.delivered','orders.cancelled') then 'orders'
      else null
    end as actual_unit,
    case
      when w.metric_key in (
        'orders.count','gmv.inr','customers.active','retailers.active','suppliers.active',
        'disputes.open','disputes.resolved','orders.delivered','orders.cancelled'
      ) then 'live'
      else 'not_supported'
    end as source_status,
    w.window_start,
    w.window_end
  from target_windows w
  order by w.display_name;
end;
$function$;

revoke all on function public.get_lokli_company_kpi_actuals() from public,anon;
grant execute on function public.get_lokli_company_kpi_actuals() to authenticated;

comment on function public.get_lokli_company_kpi_actuals() is
  'Aggregated Company Admin KPI actuals. Uses active KPI grants and returns no row-level participant data. GMV is non-cancelled order value in INR; counts use the target period except current active organization/open dispute counts.';
