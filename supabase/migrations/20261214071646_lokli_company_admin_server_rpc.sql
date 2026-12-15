-- Public PostgREST wrappers are intentionally restricted to service_role.
-- The underlying grant/revoke functions remain in the private schema.
create or replace function public.grant_lokli_company_admin(
  p_target_user_id uuid,
  p_staff_role text,
  p_permissions text[],
  p_reason text,
  p_actor_user_id uuid default null
)
returns uuid
language sql
security definer
set search_path = ''
as $function$
  select private.grant_company_admin(
    p_target_user_id, p_staff_role, p_permissions, p_reason, p_actor_user_id
  );
$function$;

create or replace function public.revoke_lokli_company_admin(
  p_target_user_id uuid,
  p_reason text,
  p_actor_user_id uuid
)
returns boolean
language sql
security definer
set search_path = ''
as $function$
  select private.revoke_company_admin(p_target_user_id, p_reason, p_actor_user_id);
$function$;

revoke all on function public.grant_lokli_company_admin(uuid, text, text[], text, uuid) from public, anon, authenticated;
revoke all on function public.revoke_lokli_company_admin(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.grant_lokli_company_admin(uuid, text, text[], text, uuid) to service_role;
grant execute on function public.revoke_lokli_company_admin(uuid, text, uuid) to service_role;

-- Staff and audit listings are available only to an already-authorized Company
-- Admin. They are read-only; browser roles cannot query the private tables.
create or replace function public.list_lokli_company_admin_staff()
returns table (
  user_id uuid,
  staff_role text,
  permissions text[],
  grant_status text,
  grant_reason text,
  granted_at timestamptz,
  revoked_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null or not exists (
    select 1 from private.company_admin_grants g
    where g.user_id = v_actor
      and g.grant_status = 'active'
      and g.revoked_at is null
      and (g.staff_role = 'super_admin' or g.permissions @> array['staff.manage']::text[])
  ) then
    raise exception 'Company staff management permission required' using errcode = '42501';
  end if;

  return query
    select g.user_id, g.staff_role, g.permissions, g.grant_status,
      g.grant_reason, g.granted_at, g.revoked_at
    from private.company_admin_grants g
    order by g.created_at desc;
end;
$function$;

create or replace function public.list_lokli_company_admin_audit_events(p_limit integer default 100)
returns table (
  id uuid,
  actor_user_id uuid,
  target_user_id uuid,
  action text,
  reason text,
  before_state jsonb,
  after_state jsonb,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null or not exists (
    select 1 from private.company_admin_grants g
    where g.user_id = v_actor
      and g.grant_status = 'active'
      and g.revoked_at is null
      and (g.staff_role = 'super_admin' or g.permissions @> array['audit.read']::text[])
  ) then
    raise exception 'Company audit read permission required' using errcode = '42501';
  end if;

  return query
    select e.id, e.actor_user_id, e.target_user_id, e.action,
      e.reason, e.before_state, e.after_state, e.created_at
    from private.company_admin_audit_events e
    order by e.created_at desc
    limit least(greatest(coalesce(p_limit, 100), 1), 200);
end;
$function$;

revoke all on function public.list_lokli_company_admin_staff() from public, anon;
revoke all on function public.list_lokli_company_admin_audit_events(integer) from public, anon;
grant execute on function public.list_lokli_company_admin_staff() to authenticated;
grant execute on function public.list_lokli_company_admin_audit_events(integer) to authenticated;

-- KPI targets are company governance data, not participant profile metadata.
create table if not exists private.company_kpi_targets (
  id uuid primary key default gen_random_uuid(),
  metric_key text not null unique check (metric_key ~ '^[a-z][a-z0-9_.-]{1,79}$'),
  display_name text not null check (char_length(btrim(display_name)) between 2 and 120),
  description text not null default '' check (char_length(description) <= 1000),
  target_value numeric(16,2) not null check (target_value >= 0),
  unit text not null check (char_length(btrim(unit)) between 1 and 32),
  period text not null check (period in ('daily', 'weekly', 'monthly', 'quarterly', 'yearly')),
  is_active boolean not null default true,
  created_by uuid references auth.users(id),
  updated_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table private.company_kpi_targets enable row level security;
revoke all on table private.company_kpi_targets from public, anon, authenticated, service_role;

create or replace function public.list_lokli_company_kpi_targets()
returns table (
  id uuid,
  metric_key text,
  display_name text,
  description text,
  target_value numeric,
  unit text,
  period text,
  is_active boolean,
  updated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null or not exists (
    select 1 from private.company_admin_grants g
    where g.user_id = v_actor and g.grant_status = 'active'
      and g.revoked_at is null
      and (g.staff_role = 'super_admin'
        or g.permissions && array['kpi.read','kpi.manage']::text[])
  ) then
    raise exception 'Company KPI read permission required' using errcode = '42501';
  end if;

  return query
    select k.id, k.metric_key, k.display_name, k.description,
      k.target_value, k.unit, k.period, k.is_active, k.updated_at
    from private.company_kpi_targets k
    order by k.is_active desc, k.display_name asc;
end;
$function$;

create or replace function public.upsert_lokli_company_kpi_target(
  p_metric_key text,
  p_display_name text,
  p_description text,
  p_target_value numeric,
  p_unit text,
  p_period text,
  p_is_active boolean default true
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_before jsonb;
  v_after jsonb;
  v_id uuid;
begin
  if v_actor is null or not exists (
    select 1 from private.company_admin_grants g
    where g.user_id = v_actor and g.grant_status = 'active'
      and g.revoked_at is null
      and (g.staff_role = 'super_admin' or g.permissions @> array['kpi.manage']::text[])
  ) then
    raise exception 'Company KPI management permission required' using errcode = '42501';
  end if;

  if p_metric_key is null or p_metric_key !~ '^[a-z][a-z0-9_.-]{1,79}$'
    or p_display_name is null or char_length(btrim(p_display_name)) not between 2 and 120
    or p_description is null or char_length(p_description) > 1000
    or p_target_value is null or p_target_value < 0 or p_target_value > 99999999999999
    or p_unit is null or char_length(btrim(p_unit)) not between 1 and 32
    or p_period is null or p_period not in ('daily', 'weekly', 'monthly', 'quarterly', 'yearly')
  then
    raise exception 'Invalid KPI target input' using errcode = '22023';
  end if;

  select to_jsonb(k) into v_before
  from private.company_kpi_targets k where k.metric_key = p_metric_key;

  insert into private.company_kpi_targets (
    metric_key, display_name, description, target_value, unit, period,
    is_active, created_by, updated_by, updated_at
  ) values (
    p_metric_key, btrim(p_display_name), p_description, p_target_value,
    btrim(p_unit), p_period, coalesce(p_is_active, true), v_actor, v_actor, now()
  )
  on conflict (metric_key) do update set
    display_name = excluded.display_name,
    description = excluded.description,
    target_value = excluded.target_value,
    unit = excluded.unit,
    period = excluded.period,
    is_active = excluded.is_active,
    updated_by = v_actor,
    updated_at = now()
  returning id into v_id;

  select to_jsonb(k) into v_after
  from private.company_kpi_targets k where k.id = v_id;

  insert into private.company_admin_audit_events (
    actor_user_id, target_user_id, action, reason, before_state, after_state
  ) values (
    v_actor, null, 'company_admin.kpi_target.upsert',
    'KPI target created or updated', v_before, v_after
  );

  return v_id;
end;
$function$;

revoke all on function public.list_lokli_company_kpi_targets() from public, anon;
revoke all on function public.upsert_lokli_company_kpi_target(text, text, text, numeric, text, text, boolean) from public, anon;
grant execute on function public.list_lokli_company_kpi_targets() to authenticated;
grant execute on function public.upsert_lokli_company_kpi_target(text, text, text, numeric, text, text, boolean) to authenticated;
