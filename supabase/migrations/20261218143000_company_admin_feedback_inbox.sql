create table if not exists private.platform_feedback (
  id uuid primary key default gen_random_uuid(),
  submitted_by uuid not null references auth.users(id) on delete cascade,
  source_workspace text not null check (source_workspace in ('customer','retailer','supplier')),
  category text not null check (category in ('product','store','delivery','payment','supplier','app','other')),
  rating smallint check (rating between 1 and 5),
  subject text not null check (char_length(btrim(subject)) between 5 and 160),
  message text not null check (char_length(btrim(message)) between 10 and 4000),
  status text not null default 'new' check (status in ('new','reviewing','resolved','dismissed')),
  assigned_admin_user_id uuid references auth.users(id) on delete set null,
  admin_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

revoke all on table private.platform_feedback from public, anon, authenticated;

create or replace function public.submit_lokli_platform_feedback(
  p_source_workspace text,
  p_category text,
  p_subject text,
  p_message text,
  p_rating smallint default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_id uuid;
begin
  if v_actor is null then
    raise exception 'Sign in before submitting feedback' using errcode = '28000';
  end if;
  if p_source_workspace not in ('customer','retailer','supplier') then
    raise exception 'Unsupported feedback workspace' using errcode = '22023';
  end if;
  if p_category not in ('product','store','delivery','payment','supplier','app','other') then
    raise exception 'Unsupported feedback category' using errcode = '22023';
  end if;
  if p_rating is not null and p_rating not between 1 and 5 then
    raise exception 'Rating must be between 1 and 5' using errcode = '22023';
  end if;
  insert into private.platform_feedback(submitted_by,source_workspace,category,rating,subject,message)
  values (v_actor,p_source_workspace,p_category,p_rating,btrim(p_subject),btrim(p_message))
  returning id into v_id;
  return v_id;
end;
$function$;

create or replace function public.list_lokli_company_admin_feedback(p_limit integer default 50)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_rows jsonb;
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if not exists (
    select 1 from private.company_admin_grants g
    where g.user_id=v_actor and g.grant_status='active'
      and (g.staff_role='super_admin' or g.permissions @> array['support.disputes.read']::text[])
  ) then
    raise exception 'Company Admin feedback read permission required' using errcode = '42501';
  end if;
  select coalesce(jsonb_agg(to_jsonb(f) order by f.created_at desc),'[]'::jsonb)
  into v_rows
  from (
    select id,submitted_by,source_workspace,category,rating,subject,message,status,
      assigned_admin_user_id,admin_note,created_at,updated_at
    from private.platform_feedback
    order by created_at desc
    limit greatest(1,least(coalesce(p_limit,50),200))
  ) f;
  return v_rows;
end;
$function$;

create or replace function public.admin_update_lokli_company_admin_feedback(
  p_feedback_id uuid,
  p_status text,
  p_admin_note text default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_before jsonb;
  v_after jsonb;
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if p_status not in ('new','reviewing','resolved','dismissed') then
    raise exception 'Unsupported feedback status' using errcode = '22023';
  end if;
  if not exists (
    select 1 from private.company_admin_grants g
    where g.user_id=v_actor and g.grant_status='active'
      and (g.staff_role='super_admin' or g.permissions @> array['support.disputes.manage']::text[])
  ) then
    raise exception 'Company Admin feedback management permission required' using errcode = '42501';
  end if;
  select to_jsonb(f) into v_before
  from private.platform_feedback f where f.id=p_feedback_id for update;
  if v_before is null then return false; end if;
  update private.platform_feedback
  set status=p_status, admin_note=nullif(btrim(coalesce(p_admin_note,'')),''),
      assigned_admin_user_id=v_actor, updated_at=now()
  where id=p_feedback_id;
  select to_jsonb(f) into v_after
  from private.platform_feedback f where f.id=p_feedback_id;
  insert into private.company_admin_audit_events(actor_user_id,target_user_id,action,reason,before_state,after_state)
  values (v_actor,null,'company_admin.feedback_update','Feedback triage status changed',v_before,v_after);
  return true;
end;
$function$;

revoke all on function public.submit_lokli_platform_feedback(text,text,text,text,smallint) from public,anon;
grant execute on function public.submit_lokli_platform_feedback(text,text,text,text,smallint) to authenticated;
revoke all on function public.list_lokli_company_admin_feedback(integer) from public,anon;
grant execute on function public.list_lokli_company_admin_feedback(integer) to authenticated;
revoke all on function public.admin_update_lokli_company_admin_feedback(uuid,text,text) from public,anon;
grant execute on function public.admin_update_lokli_company_admin_feedback(uuid,text,text) to authenticated;
