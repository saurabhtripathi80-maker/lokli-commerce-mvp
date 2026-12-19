-- Development-only behaviour: supplier organisations are active on creation so
-- the supplier workspace can be exercised end-to-end without an Admin approval gate.
-- This migration is applied only to lokli-dev; production remains unchanged.

create or replace function public.create_lokli_organization(
  p_name text,
  p_organization_type text,
  p_legal_name text default null,
  p_gstin text default null
)
returns uuid
language plpgsql
set search_path to ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_organization_id uuid;
  v_initial_status text;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  if p_organization_type not in ('retailer', 'supplier', 'brand') then
    raise exception 'Unsupported organization type' using errcode = '22023';
  end if;

  if p_name is null or length(btrim(p_name)) < 2 or length(btrim(p_name)) > 160 then
    raise exception 'Organization name must be between 2 and 160 characters' using errcode = '22023';
  end if;

  if p_gstin is not null and length(btrim(p_gstin)) <> 15 then
    raise exception 'GSTIN must contain 15 characters' using errcode = '22023';
  end if;

  -- Retailer and supplier workflows stay open in the development environment.
  -- Brand onboarding retains its existing pending status.
  v_initial_status := case
    when p_organization_type in ('retailer', 'supplier') then 'active'
    else 'pending'
  end;

  insert into public.organizations (
    name, organization_type, legal_name, gstin, status, created_by
  )
  values (
    btrim(p_name),
    p_organization_type,
    nullif(btrim(p_legal_name), ''),
    nullif(upper(btrim(p_gstin)), ''),
    v_initial_status,
    v_user_id
  )
  returning id into v_organization_id;

  insert into public.organization_memberships (
    organization_id, user_id, role, status, invited_by
  )
  values (
    v_organization_id, v_user_id, 'owner', 'active', v_user_id
  );

  return v_organization_id;
end;
$function$;
