create or replace function public.get_lokli_marketplace_stores_v2()
returns table (
  store_id uuid,
  store_name text,
  address text,
  area text,
  city text,
  postal_code text,
  delivery_radius_km numeric
)
language sql
stable
security definer
set search_path = ''
as $function$
  select
    s.id,
    s.name,
    nullif(concat_ws(', ', s.address_line1, s.address_line2, s.locality, s.city, s.state, s.postal_code), ''),
    s.locality,
    s.city,
    s.postal_code,
    s.delivery_radius_km
  from public.stores s
  join public.organizations o on o.id = s.organization_id
  where s.status = 'active'
    and o.status = 'active'
    and o.organization_type = 'retailer'
  order by s.city nulls last, s.name;
$function$;

revoke all on function public.get_lokli_marketplace_stores_v2() from public;
grant execute on function public.get_lokli_marketplace_stores_v2() to anon, authenticated;
