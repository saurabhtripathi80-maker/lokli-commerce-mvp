-- KPI ownership, thresholds, alerts and corrective-action tracking.
-- Existing KPI targets remain intact; all new target metadata is nullable/defaulted.

alter table private.company_kpi_targets
  add column if not exists owner_user_id uuid references auth.users(id) on delete set null,
  add column if not exists owner_team text,
  add column if not exists warning_threshold_pct numeric not null default 80,
  add column if not exists critical_threshold_pct numeric not null default 60;

alter table private.company_kpi_targets
  drop constraint if exists company_kpi_targets_thresholds_check;
alter table private.company_kpi_targets
  add constraint company_kpi_targets_thresholds_check
  check (
    warning_threshold_pct >= 0 and warning_threshold_pct <= 200
    and critical_threshold_pct >= 0 and critical_threshold_pct <= 200
    and critical_threshold_pct < warning_threshold_pct
  );

create table if not exists private.company_kpi_actions (
  id uuid primary key default gen_random_uuid(),
  target_id uuid not null references private.company_kpi_targets(id) on delete restrict,
  title text not null,
  description text not null default '',
  priority text not null default 'normal' check (priority in ('low','normal','high','urgent')),
  status text not null default 'open' check (status in ('open','in_progress','blocked','completed')),
  assigned_to uuid references auth.users(id) on delete set null,
  due_date date,
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint company_kpi_actions_title_check check (char_length(btrim(title)) between 3 and 160),
  constraint company_kpi_actions_description_check check (char_length(description) <= 2000)
);

create index if not exists company_kpi_actions_target_status_idx
  on private.company_kpi_actions(target_id, status, due_date);
create index if not exists company_kpi_actions_assignee_status_idx
  on private.company_kpi_actions(assigned_to, status, due_date);

alter table private.company_kpi_actions enable row level security;
revoke all on private.company_kpi_actions from public, anon, authenticated;

drop function if exists public.list_lokli_company_kpi_targets();
create function public.list_lokli_company_kpi_targets()
returns table(
  id uuid, metric_key text, display_name text, description text,
  target_value numeric, unit text, period text, is_active boolean,
  updated_at timestamptz, owner_user_id uuid, owner_team text,
  warning_threshold_pct numeric, critical_threshold_pct numeric
)
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare v_actor uuid := auth.uid();
begin
  if v_actor is null or not exists (
    select 1 from private.company_admin_grants g
    where g.user_id = v_actor and g.grant_status = 'active'
      and g.revoked_at is null
      and (g.staff_role = 'super_admin' or g.permissions && array['kpi.read','kpi.manage']::text[])
  ) then
    raise exception 'Company KPI read permission required' using errcode = '42501';
  end if;

  return query
    select k.id,k.metric_key,k.display_name,k.description,k.target_value,k.unit,k.period,
      k.is_active,k.updated_at,k.owner_user_id,k.owner_team,
      k.warning_threshold_pct,k.critical_threshold_pct
    from private.company_kpi_targets k
    order by k.is_active desc,k.display_name asc,k.period asc;
end;
$function$;

revoke all on function public.list_lokli_company_kpi_targets() from public, anon;
grant execute on function public.list_lokli_company_kpi_targets() to authenticated;

drop function if exists public.upsert_lokli_company_kpi_target(text,text,text,numeric,text,text,boolean);

create or replace function public.upsert_lokli_company_kpi_target(
  p_metric_key text,
  p_display_name text,
  p_description text,
  p_target_value numeric,
  p_unit text,
  p_period text,
  p_is_active boolean default true,
  p_owner_user_id uuid default null,
  p_owner_team text default null,
  p_warning_threshold_pct numeric default 80,
  p_critical_threshold_pct numeric default 60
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
    or p_period is null or p_period not in ('daily','weekly','monthly','quarterly','yearly')
    or p_warning_threshold_pct is null or p_warning_threshold_pct < 0 or p_warning_threshold_pct > 200
    or p_critical_threshold_pct is null or p_critical_threshold_pct < 0
    or p_critical_threshold_pct >= p_warning_threshold_pct
  then
    raise exception 'Invalid KPI target input or thresholds' using errcode = '22023';
  end if;

  if p_owner_user_id is not null and not exists (
    select 1 from private.company_admin_grants g
    where g.user_id = p_owner_user_id and g.grant_status = 'active' and g.revoked_at is null
  ) then
    raise exception 'KPI owner must be an active Lokli company admin' using errcode = '22023';
  end if;

  select to_jsonb(k) into v_before from private.company_kpi_targets k
  where k.metric_key = p_metric_key and k.period = p_period;

  insert into private.company_kpi_targets (
    metric_key,display_name,description,target_value,unit,period,is_active,
    owner_user_id,owner_team,warning_threshold_pct,critical_threshold_pct,
    created_by,updated_by,updated_at
  ) values (
    p_metric_key,btrim(p_display_name),p_description,p_target_value,btrim(p_unit),p_period,
    coalesce(p_is_active,true),p_owner_user_id,nullif(btrim(coalesce(p_owner_team,'')),''),
    p_warning_threshold_pct,p_critical_threshold_pct,v_actor,v_actor,now()
  )
  on conflict (metric_key,period) do update set
    display_name=excluded.display_name,
    description=excluded.description,
    target_value=excluded.target_value,
    unit=excluded.unit,
    is_active=excluded.is_active,
    owner_user_id=excluded.owner_user_id,
    owner_team=excluded.owner_team,
    warning_threshold_pct=excluded.warning_threshold_pct,
    critical_threshold_pct=excluded.critical_threshold_pct,
    updated_by=v_actor,
    updated_at=now()
  returning id into v_id;

  select to_jsonb(k) into v_after from private.company_kpi_targets k where k.id=v_id;
  insert into private.company_admin_audit_events(actor_user_id,target_user_id,action,reason,before_state,after_state)
  values(v_actor,null,'company_admin.kpi_target.upsert','KPI target and ownership settings created or updated',v_before,v_after);
  return v_id;
end;
$function$;

revoke all on function public.upsert_lokli_company_kpi_target(text,text,text,numeric,text,text,boolean,uuid,text,numeric,numeric) from public,anon;
grant execute on function public.upsert_lokli_company_kpi_target(text,text,text,numeric,text,text,boolean,uuid,text,numeric,numeric) to authenticated;

create or replace function public.list_lokli_company_kpi_actions(p_target_id uuid default null)
returns table(
  id uuid,target_id uuid,title text,description text,priority text,status text,
  assigned_to uuid,due_date date,created_by uuid,updated_by uuid,
  completed_at timestamptz,created_at timestamptz,updated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare v_actor uuid := auth.uid();
begin
  if v_actor is null or not exists (
    select 1 from private.company_admin_grants g
    where g.user_id=v_actor and g.grant_status='active' and g.revoked_at is null
      and (g.staff_role='super_admin' or g.permissions @> array['kpi.manage']::text[])
  ) then
    raise exception 'Company KPI management permission required' using errcode='42501';
  end if;
  return query
    select a.id,a.target_id,a.title,a.description,a.priority,a.status,a.assigned_to,
      a.due_date,a.created_by,a.updated_by,a.completed_at,a.created_at,a.updated_at
    from private.company_kpi_actions a
    where p_target_id is null or a.target_id=p_target_id
    order by case a.status when 'open' then 1 when 'in_progress' then 2 when 'blocked' then 3 else 4 end,
      a.due_date nulls last,a.created_at desc;
end;
$function$;

create or replace function public.upsert_lokli_company_kpi_action(
  p_target_id uuid,p_title text,p_description text default '',
  p_priority text default 'normal',p_status text default 'open',
  p_assigned_to uuid default null,p_due_date date default null,
  p_action_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_id uuid;
  v_before jsonb;
  v_after jsonb;
begin
  if v_actor is null or not exists (
    select 1 from private.company_admin_grants g
    where g.user_id=v_actor and g.grant_status='active' and g.revoked_at is null
      and (g.staff_role='super_admin' or g.permissions @> array['kpi.manage']::text[])
  ) then
    raise exception 'Company KPI management permission required' using errcode='42501';
  end if;
  if p_target_id is null or not exists(select 1 from private.company_kpi_targets k where k.id=p_target_id)
    or p_title is null or char_length(btrim(p_title)) not between 3 and 160
    or p_description is null or char_length(p_description)>2000
    or p_priority not in ('low','normal','high','urgent')
    or p_status not in ('open','in_progress','blocked','completed')
  then raise exception 'Invalid KPI corrective action input' using errcode='22023'; end if;

  if p_assigned_to is not null and not exists (
    select 1 from private.company_admin_grants g
    where g.user_id=p_assigned_to and g.grant_status='active' and g.revoked_at is null
  ) then raise exception 'Action assignee must be an active Lokli company admin' using errcode='22023'; end if;

  if p_action_id is not null then
    select to_jsonb(a) into v_before from private.company_kpi_actions a
    where a.id=p_action_id;
    if v_before is null then raise exception 'KPI action not found' using errcode='P0002'; end if;
    update private.company_kpi_actions a set
      target_id=p_target_id,title=btrim(p_title),description=p_description,
      priority=p_priority,status=p_status,assigned_to=p_assigned_to,due_date=p_due_date,
      updated_by=v_actor,updated_at=now(),
      completed_at=case when p_status='completed' then coalesce(a.completed_at,now()) else null end
    where a.id=p_action_id returning a.id into v_id;
  else
    insert into private.company_kpi_actions(target_id,title,description,priority,status,assigned_to,due_date,created_by,updated_by,completed_at)
    values(p_target_id,btrim(p_title),p_description,p_priority,p_status,p_assigned_to,p_due_date,v_actor,v_actor,
      case when p_status='completed' then now() else null end)
    returning id into v_id;
  end if;

  select to_jsonb(a) into v_after from private.company_kpi_actions a where a.id=v_id;
  insert into private.company_admin_audit_events(actor_user_id,target_user_id,action,reason,before_state,after_state)
  values(v_actor,null,'company_admin.kpi_action.upsert','KPI corrective action created or updated',v_before,v_after);
  return v_id;
end;
$function$;

revoke all on function public.list_lokli_company_kpi_actions(uuid) from public,anon;
grant execute on function public.list_lokli_company_kpi_actions(uuid) to authenticated;
revoke all on function public.upsert_lokli_company_kpi_action(uuid,text,text,text,text,uuid,date,uuid) from public,anon;
grant execute on function public.upsert_lokli_company_kpi_action(uuid,text,text,text,text,uuid,date,uuid) to authenticated;
