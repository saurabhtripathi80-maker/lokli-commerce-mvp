-- Persist per-admin notification read state and alert preferences.
-- Alert source records remain the canonical dispute and supplier records.
create table if not exists private.company_admin_notification_state (
  admin_user_id uuid not null references auth.users(id) on delete cascade,
  notification_key text not null,
  is_read boolean not null default false,
  read_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (admin_user_id, notification_key),
  check (char_length(notification_key) between 3 and 180)
);

create table if not exists private.company_admin_notification_preferences (
  admin_user_id uuid not null references auth.users(id) on delete cascade,
  alert_type text not null check (alert_type in ('dispute','supplier_onboarding')),
  is_enabled boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (admin_user_id, alert_type)
);

revoke all on table private.company_admin_notification_state from public, anon, authenticated;
revoke all on table private.company_admin_notification_preferences from public, anon, authenticated;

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
      'supplier_onboarding', coalesce((select is_enabled from private.company_admin_notification_preferences where admin_user_id=v_actor and alert_type='supplier_onboarding'),true)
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
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if not exists (select 1 from private.company_admin_grants g where g.user_id=v_actor and g.grant_status='active') then
    raise exception 'Active Company Admin access required' using errcode = '42501';
  end if;
  if p_notification_key is null or p_notification_key !~ '^(dispute|supplier_onboarding):[0-9a-fA-F-]{36}$' then
    raise exception 'Invalid notification key' using errcode = '22023';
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
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if not exists (select 1 from private.company_admin_grants g where g.user_id=v_actor and g.grant_status='active') then
    raise exception 'Active Company Admin access required' using errcode = '42501';
  end if;
  if p_alert_type not in ('dispute','supplier_onboarding') then
    raise exception 'Unsupported notification category' using errcode = '22023';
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
