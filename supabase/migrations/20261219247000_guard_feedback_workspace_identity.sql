-- Prevent an authenticated user from attributing feedback to a workspace they do not belong to.
-- Customer feedback remains available to every signed-in marketplace account.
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

  if p_source_workspace in ('retailer','supplier') and not exists (
    select 1
    from public.organization_memberships om
    join public.organizations o on o.id = om.organization_id
    where om.user_id = v_actor
      and om.status = 'active'
      and o.status = 'active'
      and o.organization_type = p_source_workspace
  ) then
    raise exception 'An active membership in the selected workspace is required' using errcode = '42501';
  end if;

  insert into private.platform_feedback(
    submitted_by, source_workspace, category, rating, subject, message
  )
  values (
    v_actor, p_source_workspace, p_category, p_rating, btrim(p_subject), btrim(p_message)
  )
  returning id into v_id;

  return v_id;
end;
$function$;

revoke all on function public.submit_lokli_platform_feedback(text,text,text,text,smallint) from public, anon;
grant execute on function public.submit_lokli_platform_feedback(text,text,text,text,smallint) to authenticated;
