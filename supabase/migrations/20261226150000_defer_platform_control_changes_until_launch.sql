-- Keep all platform controls non-enforcing until a separately reviewed live-launch migration.
-- Two-person approval records the decision, but does not change runtime control values.
create or replace function public.review_lokli_company_admin_platform_control(
  p_request_id uuid,
  p_approve boolean,
  p_reason text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_req private.company_admin_platform_control_requests%rowtype;
  v_current_value boolean;
begin
  if v_actor is null or not exists (
    select 1
    from private.company_admin_grants g
    where g.user_id = v_actor
      and g.grant_status = 'active'
      and g.revoked_at is null
      and g.staff_role = 'super_admin'
  ) then
    raise exception 'Super Admin permission required' using errcode = '42501';
  end if;

  if length(btrim(coalesce(p_reason, ''))) < 5 then
    raise exception 'A review reason of at least 5 characters is required' using errcode = '22023';
  end if;

  select *
  into v_req
  from private.company_admin_platform_control_requests
  where id = p_request_id
  for update;

  if not found or v_req.status <> 'pending' then
    raise exception 'Pending control request not found' using errcode = '22023';
  end if;

  if v_req.requested_by = v_actor then
    raise exception 'A different Super Admin must review this request' using errcode = '42501';
  end if;

  select is_enabled
  into v_current_value
  from private.company_admin_platform_controls
  where control_key = v_req.control_key
  for update;

  update private.company_admin_platform_control_requests
  set status = case when p_approve then 'approved' else 'rejected' end,
      reviewed_by = v_actor,
      reviewed_at = now(),
      review_reason = btrim(p_reason),
      applied_at = null
  where id = p_request_id;

  insert into private.company_admin_audit_events(
    actor_user_id, action, reason, before_state, after_state, request_id
  )
  values (
    v_actor,
    case when p_approve then 'platform_control.approved_deferred' else 'platform_control.rejected' end,
    btrim(p_reason),
    jsonb_build_object(
      'control_key', v_req.control_key,
      'is_enabled', v_current_value,
      'request_id', p_request_id
    ),
    jsonb_build_object(
      'control_key', v_req.control_key,
      'is_enabled', v_current_value,
      'proposed_value', v_req.proposed_value,
      'request_status', case when p_approve then 'approved_deferred_to_launch' else 'rejected' end,
      'applied', false
    ),
    p_request_id
  );

  return true;
end;
$function$;

revoke all on function public.review_lokli_company_admin_platform_control(uuid,boolean,text) from public, anon;
grant execute on function public.review_lokli_company_admin_platform_control(uuid,boolean,text) to authenticated;
