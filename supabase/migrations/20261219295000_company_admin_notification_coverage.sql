-- Expand Company Admin alert coverage without changing operational records.
-- Industry-standard pattern: event-source-of-truth alerts, per-admin preferences/read state,
-- stable idempotent keys, least-privilege RPC access, and no automatic operational mutation.

alter table private.company_admin_notification_preferences
  drop constraint if exists company_admin_notification_preferences_alert_type_check;
alter table private.company_admin_notification_preferences
  add constraint company_admin_notification_preferences_alert_type_check
  check (alert_type in ('dispute','supplier_onboarding','manufacturer_onboarding','supplier_dispatch'));

create or replace function public.list_lokli_company_admin_notifications()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_result jsonb;
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if not exists (
    select 1 from private.company_admin_grants g
    where g.user_id = v_actor and g.grant_status = 'active'
      and g.revoked_at is null
  ) then
    raise exception 'Active Company Admin access required' using errcode = '42501';
  end if;

  with alerts as (
    select d.id::text as id, 'dispute:' || d.id::text as notification_key,
      d.case_number as reference, d.subject as title, d.status,
      'dispute'::text as alert_type, d.created_at
    from private.platform_disputes d
    where d.status not in ('resolved','closed')

    union all

    select o.id::text, 'supplier_onboarding:' || o.id::text,
      o.id::text, o.name, o.status, 'supplier_onboarding'::text, o.created_at
    from public.organizations o
    where lower(o.organization_type) = 'supplier'
      and lower(o.status) in ('pending','review')

    union all

    select o.id::text, 'manufacturer_onboarding:' || o.id::text,
      o.id::text, o.name, o.status, 'manufacturer_onboarding'::text, o.created_at
    from public.organizations o
    where lower(o.organization_type) = 'manufacturer'
      and lower(o.status) in ('pending','review')

    union all

    select po.id::text, 'supplier_dispatch:' || po.id::text,
      po.po_number, coalesce(po.supplier_name_snapshot, supplier.name, 'Supplier') ||
        ' · ' || po.po_number,
      po.status, 'supplier_dispatch'::text, po.expected_delivery_date::timestamptz
    from public.purchase_orders po
    left join public.organizations supplier on supplier.id = po.supplier_organization_id
    where po.expected_delivery_date is not null
      and po.expected_delivery_date < (now() at time zone 'Asia/Kolkata')::date
      and po.status in ('confirmed','partially_dispatched','pending_supplier_confirmation')
      and exists (
        select 1 from public.purchase_order_items poi
        where poi.purchase_order_id = po.id
          and coalesce((
            select sum(di.quantity_dispatched)
            from public.purchase_order_dispatch_items di
            join public.purchase_order_dispatches pd on pd.id = di.dispatch_id
            where pd.purchase_order_id = po.id
              and di.purchase_order_item_id = poi.id
          ),0) < poi.ordered_quantity
      )
  )
  select jsonb_build_object(
    'items', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', a.id,
          'notification_key', a.notification_key,
          'reference', a.reference,
          'title', a.title,
          'status', a.status,
          'alert_type', a.alert_type,
          'created_at', a.created_at,
          'is_read', coalesce(s.is_read, false),
          'is_enabled', coalesce(p.is_enabled, true)
        ) order by a.created_at desc
      )
      from alerts a
      left join private.company_admin_notification_state s
        on s.admin_user_id = v_actor and s.notification_key = a.notification_key
      left join private.company_admin_notification_preferences p
        on p.admin_user_id = v_actor and p.alert_type = a.alert_type
    ), '[]'::jsonb),
    'preferences', jsonb_build_object(
      'dispute', coalesce((select is_enabled from private.company_admin_notification_preferences where admin_user_id=v_actor and alert_type='dispute'),true),
      'supplier_onboarding', coalesce((select is_enabled from private.company_admin_notification_preferences where admin_user_id=v_actor and alert_type='supplier_onboarding'),true),
      'manufacturer_onboarding', coalesce((select is_enabled from private.company_admin_notification_preferences where admin_user_id=v_actor and alert_type='manufacturer_onboarding'),true),
      'supplier_dispatch', coalesce((select is_enabled from private.company_admin_notification_preferences where admin_user_id=v_actor and alert_type='supplier_dispatch'),true)
    )
  ) into v_result;
  return v_result;
end;
$function$;

create or replace function public.set_lokli_company_admin_notification_read(
  p_notification_key text,
  p_is_read boolean
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare v_actor uuid := auth.uid();
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if not exists (
    select 1 from private.company_admin_grants g
    where g.user_id=v_actor and g.grant_status='active' and g.revoked_at is null
  ) then
    raise exception 'Active Company Admin access required' using errcode = '42501';
  end if;
  if p_notification_key is null
    or p_notification_key !~ '^(dispute|supplier_onboarding|manufacturer_onboarding|supplier_dispatch):[0-9a-fA-F-]{36}$'
    or p_is_read is null
  then
    raise exception 'Invalid notification read-state input' using errcode = '22023';
  end if;
  insert into private.company_admin_notification_state(admin_user_id,notification_key,is_read,read_at,updated_at)
  values(v_actor,p_notification_key,p_is_read,case when p_is_read then now() else null end,now())
  on conflict(admin_user_id,notification_key) do update
    set is_read=excluded.is_read,read_at=excluded.read_at,updated_at=now();
  return true;
end;
$function$;

create or replace function public.set_lokli_company_admin_notification_preference(
  p_alert_type text,
  p_is_enabled boolean
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare v_actor uuid := auth.uid();
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if not exists (
    select 1 from private.company_admin_grants g
    where g.user_id=v_actor and g.grant_status='active' and g.revoked_at is null
  ) then
    raise exception 'Active Company Admin access required' using errcode = '42501';
  end if;
  if p_alert_type is null
    or p_alert_type not in ('dispute','supplier_onboarding','manufacturer_onboarding','supplier_dispatch')
    or p_is_enabled is null
  then
    raise exception 'Unsupported notification preference' using errcode = '22023';
  end if;
  insert into private.company_admin_notification_preferences(admin_user_id,alert_type,is_enabled,updated_at)
  values(v_actor,p_alert_type,p_is_enabled,now())
  on conflict(admin_user_id,alert_type) do update
    set is_enabled=excluded.is_enabled,updated_at=now();
  return true;
end;
$function$;

revoke all on function public.list_lokli_company_admin_notifications() from public, anon;
grant execute on function public.list_lokli_company_admin_notifications() to authenticated;
revoke all on function public.set_lokli_company_admin_notification_read(text,boolean) from public, anon;
grant execute on function public.set_lokli_company_admin_notification_read(text,boolean) to authenticated;
revoke all on function public.set_lokli_company_admin_notification_preference(text,boolean) from public, anon;
grant execute on function public.set_lokli_company_admin_notification_preference(text,boolean) to authenticated;
