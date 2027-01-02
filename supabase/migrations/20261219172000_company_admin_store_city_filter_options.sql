create or replace function public.get_lokli_company_admin_store_directory(
  p_query text default null,
  p_status text default null,
  p_city text default null,
  p_limit integer default 50,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_result jsonb;
  v_limit integer := greatest(1, least(coalesce(p_limit, 50), 200));
  v_offset integer := greatest(0, coalesce(p_offset, 0));
  v_query text := nullif(btrim(coalesce(p_query, '')), '');
  v_status text := nullif(btrim(coalesce(p_status, '')), '');
  v_city text := nullif(btrim(coalesce(p_city, '')), '');
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  if not exists (
    select 1
    from private.company_admin_grants g
    where g.user_id = v_actor
      and g.grant_status = 'active'
      and (
        g.staff_role = 'super_admin'
        or g.permissions @> array['platform.read']::text[]
      )
  ) then
    raise exception 'Company Admin platform read permission required' using errcode = '42501';
  end if;

  if v_status is not null and v_status not in ('draft', 'active', 'suspended') then
    raise exception 'Invalid store status filter' using errcode = '22023';
  end if;

  with base as (
    select
      s.id, s.name, s.store_code, s.organization_id,
      s.address_line1, s.address_line2, s.locality, s.city, s.state, s.postal_code,
      s.latitude, s.longitude, s.delivery_radius_km, s.status, s.created_at, s.updated_at,
      o.name as organization_name, o.legal_name, o.gstin, o.status as organization_status,
      owner.full_name as owner_name, owner.phone as owner_phone, owner_user.email as owner_email,
      coalesce(team.active_team_members, 0) as active_team_members,
      coalesce(team.pending_team_members, 0) as pending_team_members,
      coalesce(orders.orders_30d, 0) as orders_30d,
      coalesce(orders.gmv_30d_paise, 0) as gmv_30d_paise,
      coalesce(orders.all_orders, 0) as all_orders,
      coalesce(products.total_products, 0) as total_products,
      coalesce(products.active_products, 0) as active_products
    from public.stores s
    left join public.organizations o on o.id = s.organization_id
    left join lateral (
      select om.user_id
      from public.organization_memberships om
      where om.organization_id = s.organization_id
        and om.role = 'owner'
        and om.status = 'active'
      order by om.created_at asc
      limit 1
    ) owner_membership on true
    left join public.profiles owner on owner.id = owner_membership.user_id
    left join auth.users owner_user on owner_user.id = owner_membership.user_id
    left join lateral (
      select
        count(*) filter (where sm.status = 'active')::integer as active_team_members,
        count(*) filter (where sm.status = 'invited')::integer as pending_team_members
      from public.store_memberships sm
      where sm.store_id = s.id
    ) team on true
    left join lateral (
      select
        count(*) filter (where so.created_at >= now() - interval '30 days')::integer as orders_30d,
        coalesce(sum(so.grand_total_paise) filter (
          where so.created_at >= now() - interval '30 days'
            and so.status <> 'cancelled'
        ), 0)::bigint as gmv_30d_paise,
        count(*)::integer as all_orders
      from public.store_orders so
      where so.store_id = s.id
    ) orders on true
    left join lateral (
      select
        count(*)::integer as total_products,
        count(*) filter (where p.status = 'active')::integer as active_products
      from public.products p
      where p.owner_store_id = s.id
    ) products on true
  ),
  filtered as (
    select *
    from base b
    where (v_status is null or b.status = v_status)
      and (v_city is null or lower(coalesce(b.city, '')) = lower(v_city))
      and (
        v_query is null
        or concat_ws(' ', b.name, b.store_code, b.organization_name, b.legal_name,
          b.owner_name, b.owner_email, b.owner_phone, b.locality, b.city,
          b.state, b.postal_code, b.gstin) ilike '%' || v_query || '%'
      )
  )
  select jsonb_build_object(
    'summary', jsonb_build_object(
      'total_stores', (select count(*)::integer from public.stores),
      'active_stores', (select count(*)::integer from public.stores where status = 'active'),
      'draft_stores', (select count(*)::integer from public.stores where status = 'draft'),
      'suspended_stores', (select count(*)::integer from public.stores where status = 'suspended'),
      'retailer_organizations', (select count(*)::integer from public.organizations where organization_type = 'retailer'),
      'orders_30d', (select count(*)::integer from public.store_orders where created_at >= now() - interval '30 days'),
      'gmv_30d_paise', (select coalesce(sum(grand_total_paise) filter (where status <> 'cancelled'), 0)::bigint from public.store_orders where created_at >= now() - interval '30 days')
    ),
    'total_filtered', (select count(*)::integer from filtered),
    'limit', v_limit,
    'offset', v_offset,
    'cities', coalesce((
      select jsonb_agg(city_name order by lower(city_name))
      from (
        select distinct b.city as city_name
        from base b
        where nullif(btrim(coalesce(b.city, '')), '') is not null
      ) city_values
    ), '[]'::jsonb),
    'stores', coalesce((
      select jsonb_agg(to_jsonb(page_row) order by page_row.created_at desc, page_row.id)
      from (
        select * from filtered
        order by created_at desc, id
        limit v_limit offset v_offset
      ) page_row
    ), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$function$;

revoke all on function public.get_lokli_company_admin_store_directory(text,text,text,integer,integer) from public, anon;
grant execute on function public.get_lokli_company_admin_store_directory(text,text,text,integer,integer) to authenticated;
