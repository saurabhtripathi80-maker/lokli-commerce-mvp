create or replace function public.create_lokli_retailer_store(
  p_organization_name text,
  p_store_name text,
  p_legal_name text default null,
  p_gstin text default null,
  p_address_line1 text default null,
  p_address_line2 text default null,
  p_locality text default null,
  p_city text default null,
  p_state text default null,
  p_postal_code text default null,
  p_delivery_radius_km numeric default 5
)
returns table (organization_id uuid, store_id uuid)
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_organization_id uuid;
  v_store_id uuid;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  if p_store_name is null
     or length(btrim(p_store_name)) < 2
     or length(btrim(p_store_name)) > 160 then
    raise exception 'Store name must be between 2 and 160 characters' using errcode = '22023';
  end if;

  if p_delivery_radius_km is not null and p_delivery_radius_km < 0 then
    raise exception 'Delivery radius cannot be negative' using errcode = '22023';
  end if;

  -- Reuse the existing organization-creation policy path. The call and all
  -- following inserts share this transaction: partial onboarding is rolled back.
  v_organization_id := public.create_lokli_organization(
    p_organization_name,
    'retailer',
    p_legal_name,
    p_gstin
  );

  insert into public.stores (
    organization_id, name, address_line1, address_line2, locality, city,
    state, postal_code, country_code, delivery_radius_km, status, created_by
  )
  values (
    v_organization_id, btrim(p_store_name),
    nullif(btrim(p_address_line1), ''), nullif(btrim(p_address_line2), ''),
    nullif(btrim(p_locality), ''), nullif(btrim(p_city), ''),
    nullif(btrim(p_state), ''), nullif(btrim(p_postal_code), ''),
    'IN', p_delivery_radius_km, 'draft', v_user_id
  )
  returning id into v_store_id;

  insert into public.store_memberships (
    store_id, organization_id, user_id, role, status, created_by
  )
  values (v_store_id, v_organization_id, v_user_id, 'owner', 'active', v_user_id);

  return query select v_organization_id, v_store_id;
end;
$function$;

revoke all on function public.create_lokli_retailer_store(
  text, text, text, text, text, text, text, text, text, text, numeric
) from public, anon;

grant execute on function public.create_lokli_retailer_store(
  text, text, text, text, text, text, text, text, text, text, numeric
) to authenticated;
