-- Retailer owners can use their own store immediately after authenticated setup.
-- Supplier and brand onboarding retain their existing pending lifecycle.
-- Store/org membership, RLS and tenant isolation remain enforced.

create or replace function public.create_lokli_organization(
  p_name text,
  p_organization_type text,
  p_legal_name text default null,
  p_gstin text default null
)
returns uuid
language plpgsql
set search_path = ''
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

  v_initial_status := case when p_organization_type = 'retailer' then 'active' else 'pending' end;

  insert into public.organizations (
    name, organization_type, legal_name, gstin, status, created_by
  )
  values (
    btrim(p_name), p_organization_type, nullif(btrim(p_legal_name), ''),
    nullif(upper(btrim(p_gstin)), ''), v_initial_status, v_user_id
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

revoke all on function public.create_lokli_organization(text,text,text,text) from public, anon;
grant execute on function public.create_lokli_organization(text,text,text,text) to authenticated;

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
    'IN', p_delivery_radius_km, 'active', v_user_id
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
  text,text,text,text,text,text,text,text,text,text,numeric
) from public, anon;
grant execute on function public.create_lokli_retailer_store(
  text,text,text,text,text,text,text,text,text,text,numeric
) to authenticated;

-- Enable the existing ABC MART dev tenant immediately. Exact UUIDs prevent
-- accidentally activating another retailer or a similarly named store.
do $activation$
begin
  if not exists (
    select 1 from public.organizations
    where id = '1d4e2cad-185c-4d45-8922-24ded4d73519'
      and organization_type = 'retailer'
      and name = 'ABC MART'
  ) then
    raise exception 'Expected ABC MART retailer organisation was not found';
  end if;

  if not exists (
    select 1 from public.stores
    where id = 'bda339ec-28fe-4dd7-a6fd-82db2893b727'
      and organization_id = '1d4e2cad-185c-4d45-8922-24ded4d73519'
      and name = 'ABC MART'
  ) then
    raise exception 'Expected ABC MART store was not found';
  end if;

  update public.organizations
     set status = 'active', updated_at = now()
   where id = '1d4e2cad-185c-4d45-8922-24ded4d73519'
     and organization_type = 'retailer'
     and status = 'pending';

  update public.stores
     set status = 'active', updated_at = now()
   where id = 'bda339ec-28fe-4dd7-a6fd-82db2893b727'
     and organization_id = '1d4e2cad-185c-4d45-8922-24ded4d73519'
     and status = 'draft';
end;
$activation$;
