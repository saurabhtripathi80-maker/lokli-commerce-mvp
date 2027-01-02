-- Do not expose draft/pending retailer coordinates through the public directory's
-- distance-calculation endpoint. Only active, approved stores may return a distance
-- or delivery-time aggregate. Draft stores remain discoverable by public area fields.
create or replace function public.get_lokli_customer_nearby_retailers_v1(
  p_customer_latitude numeric default null,
  p_customer_longitude numeric default null,
  p_locality text default null,
  p_city text default null,
  p_postal_code text default null
)
returns table (
  store_id uuid,
  store_name text,
  address text,
  area text,
  city text,
  postal_code text,
  delivery_radius_km numeric,
  listing_status text,
  can_order boolean,
  distance_km numeric,
  average_delivery_minutes integer,
  has_delivery_history boolean
)
language sql
stable
security definer
set search_path = ''
as $function$
  with candidates as (
    select
      s.id,
      s.name,
      nullif(concat_ws(', ',
        case when s.status = 'active' and o.status = 'active' then s.address_line1 end,
        case when s.status = 'active' and o.status = 'active' then s.address_line2 end,
        s.locality, s.city, s.state, s.postal_code
      ), '') as public_address,
      s.locality,
      s.city,
      s.postal_code,
      s.delivery_radius_km,
      s.status as store_status,
      o.status as organization_status,
      case
        when s.status = 'active'
          and o.status = 'active'
          and p_customer_latitude between -90 and 90
          and p_customer_longitude between -180 and 180
          and s.latitude is not null
          and s.longitude is not null
        then round((
          6371 * acos(least(1::numeric, greatest(-1::numeric,
            cos(radians(p_customer_latitude)) * cos(radians(s.latitude))
            * cos(radians(s.longitude) - radians(p_customer_longitude))
            + sin(radians(p_customer_latitude)) * sin(radians(s.latitude))
          )))
        )::numeric, 2)
        else null
      end as distance_km,
      delivery.average_minutes,
      delivery.has_history
    from public.stores s
    join public.organizations o on o.id = s.organization_id
    left join lateral (
      select
        round(avg(extract(epoch from (so.delivered_at - coalesce(so.accepted_at, so.created_at))) / 60))::integer as average_minutes,
        count(*) > 0 as has_history
      from public.store_orders so
      where so.store_id = s.id
        and s.status = 'active'
        and o.status = 'active'
        and so.status = 'delivered'
        and so.delivered_at >= now() - interval '30 days'
        and so.delivered_at >= coalesce(so.accepted_at, so.created_at)
    ) delivery on true
    where o.organization_type = 'retailer'
      and o.status in ('pending', 'active')
      and s.status in ('draft', 'active')
  )
  select
    c.id,
    c.name,
    c.public_address,
    c.locality,
    c.city,
    c.postal_code,
    c.delivery_radius_km,
    case
      when c.store_status = 'active' and c.organization_status = 'active' then 'open'
      else 'opening_soon'
    end,
    c.store_status = 'active' and c.organization_status = 'active',
    c.distance_km,
    c.average_minutes,
    coalesce(c.has_history, false)
  from candidates c
  order by
    case
      when nullif(btrim(p_postal_code), '') is not null and c.postal_code = btrim(p_postal_code) then 0
      when nullif(btrim(p_locality), '') is not null and lower(coalesce(c.locality, '')) = lower(btrim(p_locality)) then 1
      when nullif(btrim(p_city), '') is not null and lower(coalesce(c.city, '')) = lower(btrim(p_city)) then 2
      else 3
    end,
    c.distance_km asc nulls last,
    c.average_minutes asc nulls last,
    c.name asc;
$function$;

revoke all on function public.get_lokli_customer_nearby_retailers_v1(numeric,numeric,text,text,text) from public;
grant execute on function public.get_lokli_customer_nearby_retailers_v1(numeric,numeric,text,text,text) to anon, authenticated;
