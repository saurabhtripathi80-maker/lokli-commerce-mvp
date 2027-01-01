create or replace function public.get_lokli_company_admin_customer_directory(
  p_period text default '30d',
  p_segment text default 'registered',
  p_limit integer default 50,
  p_offset integer default 0
)
returns table(
  customer_id uuid,
  full_name text,
  phone text,
  account_status text,
  registered_at timestamptz,
  order_count bigint,
  last_order_at timestamptz,
  total_count bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_since timestamptz;
  v_segment text := lower(coalesce(p_segment, 'registered'));
begin
  if auth.uid() is null or not exists (
    select 1
    from private.company_admin_grants g
    where g.user_id = (select auth.uid())
      and g.grant_status = 'active'
      and g.revoked_at is null
      and (g.staff_role = 'super_admin' or g.permissions @> array['platform.read']::text[])
  ) then
    raise exception 'active_company_admin_read_permission_required' using errcode = '42501';
  end if;

  v_since := case lower(coalesce(p_period, '30d'))
    when '7d' then now() - interval '7 days'
    when '30d' then now() - interval '30 days'
    when '90d' then now() - interval '90 days'
    when '365d' then now() - interval '365 days'
    else now() - interval '30 days'
  end;

  if v_segment not in ('registered', 'active', 'repeat') then
    raise exception 'unsupported_customer_segment' using errcode = '22023';
  end if;

  return query
  with customer_activity as (
    select
      p.id as customer_id,
      p.full_name,
      p.phone,
      p.account_status::text as account_status,
      p.created_at as registered_at,
      count(o.id) filter (where o.status <> 'cancelled')::bigint as order_count,
      max(o.created_at) filter (where o.status <> 'cancelled') as last_order_at
    from public.profiles p
    left join public.store_orders o
      on o.customer_id = p.id
     and o.created_at >= v_since
     and o.status <> 'cancelled'
    where p.role = 'customer'
      and (v_segment <> 'registered' or p.created_at >= v_since)
    group by p.id, p.full_name, p.phone, p.account_status, p.created_at
  ),
  filtered as (
    select *
    from customer_activity a
    where (v_segment = 'registered')
       or (v_segment = 'active' and a.order_count >= 1)
       or (v_segment = 'repeat' and a.order_count >= 2)
  )
  select
    f.customer_id, f.full_name, f.phone, f.account_status, f.registered_at,
    f.order_count, f.last_order_at, count(*) over()::bigint
  from filtered f
  order by
    case when v_segment = 'registered' then f.registered_at end desc nulls last,
    f.last_order_at desc nulls last,
    f.full_name asc
  limit greatest(1, least(coalesce(p_limit, 50), 100))
  offset greatest(0, coalesce(p_offset, 0));
end;
$$;

revoke all on function public.get_lokli_company_admin_customer_directory(text,text,integer,integer) from public, anon;
grant execute on function public.get_lokli_company_admin_customer_directory(text,text,integer,integer) to authenticated;
