-- Audited Company Admin lifecycle controls for Lokli manufacturers.
-- Suspension removes a manufacturer from retailer brand discovery without deleting products,
-- SKUs, purchase history, offers, or retailer assortment records.
create or replace function public.admin_set_lokli_manufacturer_status(
  p_manufacturer_organization_id uuid,
  p_status text,
  p_reason text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_before jsonb;
  v_after jsonb;
  v_profile private.manufacturer_profiles%rowtype;
  v_org public.organizations%rowtype;
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  if not exists (
    select 1
    from private.company_admin_grants g
    where g.user_id = v_actor
      and g.grant_status = 'active'
      and g.revoked_at is null
      and (g.staff_role = 'super_admin' or g.permissions @> array['platform.manage']::text[])
  ) then
    raise exception 'Company Admin manufacturer management permission required' using errcode = '42501';
  end if;

  if p_manufacturer_organization_id is null or p_status is null or p_status not in ('approved','suspended') then
    raise exception 'Invalid manufacturer or lifecycle status' using errcode = '22023';
  end if;

  if p_reason is null or char_length(btrim(p_reason)) < 5 or char_length(btrim(p_reason)) > 1000 then
    raise exception 'A reason between 5 and 1000 characters is required' using errcode = '22023';
  end if;

  select * into v_org
  from public.organizations o
  where o.id = p_manufacturer_organization_id
    and o.organization_type = 'supplier'
  for update;

  if not found then
    raise exception 'Manufacturer organisation not found' using errcode = 'P0002';
  end if;

  select * into v_profile
  from private.manufacturer_profiles mp
  where mp.organization_id = p_manufacturer_organization_id
  for update;

  if not found then
    raise exception 'Manufacturer profile not found' using errcode = 'P0002';
  end if;

  if p_status = 'approved' and v_profile.onboarding_status = 'pending' then
    raise exception 'Pending onboarding must be completed through the manufacturer review workflow' using errcode = '22023';
  end if;

  v_before := jsonb_build_object(
    'organization', to_jsonb(v_org),
    'manufacturer_profile', to_jsonb(v_profile)
  );

  update public.organizations
  set status = case when p_status = 'suspended' then 'suspended' else 'active' end,
      updated_at = now()
  where id = p_manufacturer_organization_id;

  update private.manufacturer_profiles
  set onboarding_status = p_status,
      updated_by = v_actor,
      updated_at = now()
  where organization_id = p_manufacturer_organization_id;

  select jsonb_build_object(
    'organization', to_jsonb(o),
    'manufacturer_profile', to_jsonb(mp)
  ) into v_after
  from public.organizations o
  join private.manufacturer_profiles mp on mp.organization_id = o.id
  where o.id = p_manufacturer_organization_id;

  insert into private.company_admin_audit_events(
    actor_user_id, target_user_id, action, reason, before_state, after_state
  ) values (
    v_actor, null, 'company_admin.manufacturer.status_changed',
    btrim(p_reason), v_before, v_after
  );

  return jsonb_build_object(
    'organization_id', p_manufacturer_organization_id,
    'status', p_status,
    'organization_status', case when p_status = 'suspended' then 'suspended' else 'active' end
  );
end;
$function$;

revoke all on function public.admin_set_lokli_manufacturer_status(uuid,text,text) from public, anon;
grant execute on function public.admin_set_lokli_manufacturer_status(uuid,text,text) to authenticated;
