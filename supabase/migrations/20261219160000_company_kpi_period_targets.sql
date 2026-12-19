-- Allow one target per KPI and reporting period.
-- Existing metric keys and targets are preserved; only the uniqueness rule changes.

alter table private.company_kpi_targets
  drop constraint if exists company_kpi_targets_metric_key_key;

alter table private.company_kpi_targets
  add constraint company_kpi_targets_metric_period_key unique (metric_key, period);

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
  from private.company_kpi_targets k
  where k.metric_key = p_metric_key and k.period = p_period;

  insert into private.company_kpi_targets (
    metric_key, display_name, description, target_value, unit, period,
    is_active, created_by, updated_by, updated_at
  ) values (
    p_metric_key, btrim(p_display_name), p_description, p_target_value,
    btrim(p_unit), p_period, coalesce(p_is_active, true), v_actor, v_actor, now()
  )
  on conflict (metric_key, period) do update set
    display_name = excluded.display_name,
    description = excluded.description,
    target_value = excluded.target_value,
    unit = excluded.unit,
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

revoke all on function public.upsert_lokli_company_kpi_target(text,text,text,numeric,text,text,boolean) from public, anon;
grant execute on function public.upsert_lokli_company_kpi_target(text,text,text,numeric,text,text,boolean) to authenticated;

comment on constraint company_kpi_targets_metric_period_key on private.company_kpi_targets is
  'One configured target per metric and reporting period; supports daily through yearly target windows.';
