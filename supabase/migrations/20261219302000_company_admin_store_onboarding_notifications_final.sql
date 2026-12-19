alter table private.company_admin_notification_preferences
  drop constraint if exists company_admin_notification_preferences_alert_type_check;
alter table private.company_admin_notification_preferences
  add constraint company_admin_notification_preferences_alert_type_check
  check (alert_type = any (array['dispute','supplier_onboarding','manufacturer_onboarding','supplier_dispatch','store_onboarding']::text[]));

create or replace function public.list_lokli_company_admin_notifications()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare v_actor uuid:=auth.uid(); v_result jsonb;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 if not exists(select 1 from private.company_admin_grants g where g.user_id=v_actor and g.grant_status='active' and g.revoked_at is null) then
  raise exception 'Active Company Admin access required' using errcode='42501';
 end if;
 with alerts as (
  select d.id::text id,'dispute:'||d.id::text notification_key,d.case_number reference,d.subject title,d.status,'dispute'::text alert_type,d.created_at
  from private.platform_disputes d where d.status not in ('resolved','closed')
  union all
  select o.id::text,'supplier_onboarding:'||o.id::text,o.id::text,o.name,o.status,'supplier_onboarding'::text,o.created_at
  from public.organizations o where lower(o.organization_type)='supplier' and lower(o.status) in ('pending','review')
  union all
  select o.id::text,'manufacturer_onboarding:'||o.id::text,o.id::text,o.name,o.status,'manufacturer_onboarding'::text,o.created_at
  from public.organizations o where lower(o.organization_type)='manufacturer' and lower(o.status) in ('pending','review')
  union all
  select po.id::text,'supplier_dispatch:'||po.id::text,po.po_number,
    coalesce(po.supplier_name_snapshot,supplier.name,'Supplier')||' · '||po.po_number,
    po.status,'supplier_dispatch'::text,po.expected_delivery_date::timestamptz
  from public.purchase_orders po
  left join public.organizations supplier on supplier.id=po.supplier_organization_id
  where po.expected_delivery_date is not null
   and po.expected_delivery_date<(now() at time zone 'Asia/Kolkata')::date
   and po.status in ('confirmed','partially_dispatched','pending_supplier_confirmation')
   and exists(select 1 from public.purchase_order_items poi where poi.purchase_order_id=po.id
    and coalesce((select sum(di.quantity_dispatched) from public.purchase_order_dispatch_items di
      join public.purchase_order_dispatches pd on pd.id=di.dispatch_id
      where pd.purchase_order_id=po.id and di.purchase_order_item_id=poi.id),0)<poi.ordered_quantity)
  union all
  select coalesce(s.id,o.id)::text,
    'store_onboarding:'||coalesce(s.id,o.id)::text,
    coalesce(s.store_code,o.id::text),
    coalesce(s.name,o.name),
    coalesce(s.status,o.status),
    'store_onboarding'::text,
    coalesce(s.created_at,o.created_at)
  from public.organizations o
  left join public.stores s on s.organization_id=o.id
  left join private.company_store_onboarding_reviews r on r.store_id=s.id
  where lower(o.organization_type)='retailer'
    and (lower(o.status)='pending' or s.status='draft' or r.review_status in ('pending','in_review','changes_requested','rejected'))
 )
 select jsonb_build_object(
  'items',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'notification_key',a.notification_key,'reference',a.reference,'title',a.title,'status',a.status,'alert_type',a.alert_type,'created_at',a.created_at,'is_read',coalesce(s.is_read,false),'is_enabled',coalesce(p.is_enabled,true)) order by a.created_at desc)
   from alerts a left join private.company_admin_notification_state s on s.admin_user_id=v_actor and s.notification_key=a.notification_key
   left join private.company_admin_notification_preferences p on p.admin_user_id=v_actor and p.alert_type=a.alert_type),'[]'::jsonb),
  'preferences',jsonb_build_object(
   'dispute',coalesce((select is_enabled from private.company_admin_notification_preferences where admin_user_id=v_actor and alert_type='dispute'),true),
   'supplier_onboarding',coalesce((select is_enabled from private.company_admin_notification_preferences where admin_user_id=v_actor and alert_type='supplier_onboarding'),true),
   'manufacturer_onboarding',coalesce((select is_enabled from private.company_admin_notification_preferences where admin_user_id=v_actor and alert_type='manufacturer_onboarding'),true),
   'supplier_dispatch',coalesce((select is_enabled from private.company_admin_notification_preferences where admin_user_id=v_actor and alert_type='supplier_dispatch'),true),
   'store_onboarding',coalesce((select is_enabled from private.company_admin_notification_preferences where admin_user_id=v_actor and alert_type='store_onboarding'),true)
  )
 ) into v_result;
 return v_result;
end;
$function$;

create or replace function public.set_lokli_company_admin_notification_preference(p_alert_type text,p_is_enabled boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare v_actor uuid:=auth.uid();
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 if not exists(select 1 from private.company_admin_grants g where g.user_id=v_actor and g.grant_status='active' and g.revoked_at is null) then raise exception 'Active Company Admin access required' using errcode='42501'; end if;
 if p_alert_type is null or p_alert_type not in ('dispute','supplier_onboarding','manufacturer_onboarding','supplier_dispatch','store_onboarding') or p_is_enabled is null then
  raise exception 'Unsupported notification preference' using errcode='22023'; end if;
 insert into private.company_admin_notification_preferences(admin_user_id,alert_type,is_enabled,updated_at)
 values(v_actor,p_alert_type,p_is_enabled,now())
 on conflict(admin_user_id,alert_type) do update set is_enabled=excluded.is_enabled,updated_at=now();
 return true;
end;
$function$;

create or replace function public.set_lokli_company_admin_notification_read(p_notification_key text,p_is_read boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare v_actor uuid:=auth.uid();
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 if not exists(select 1 from private.company_admin_grants g where g.user_id=v_actor and g.grant_status='active' and g.revoked_at is null) then raise exception 'Active Company Admin access required' using errcode='42501'; end if;
 if p_notification_key is null or p_notification_key !~ '^(dispute|supplier_onboarding|manufacturer_onboarding|supplier_dispatch|store_onboarding):[0-9a-fA-F-]{36}$' or p_is_read is null then
  raise exception 'Invalid notification read-state input' using errcode='22023'; end if;
 insert into private.company_admin_notification_state(admin_user_id,notification_key,is_read,read_at,updated_at)
 values(v_actor,p_notification_key,p_is_read,case when p_is_read then now() else null end,now())
 on conflict(admin_user_id,notification_key) do update set is_read=excluded.is_read,read_at=excluded.read_at,updated_at=now();
 return true;
end;
$function$;

revoke all on function public.list_lokli_company_admin_notifications() from public,anon;
revoke all on function public.set_lokli_company_admin_notification_preference(text,boolean) from public,anon;
revoke all on function public.set_lokli_company_admin_notification_read(text,boolean) from public,anon;
grant execute on function public.list_lokli_company_admin_notifications() to authenticated;
grant execute on function public.set_lokli_company_admin_notification_preference(text,boolean) to authenticated;
grant execute on function public.set_lokli_company_admin_notification_read(text,boolean) to authenticated;


-- Reassert the complete city-options payload after all historical Admin migrations.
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
