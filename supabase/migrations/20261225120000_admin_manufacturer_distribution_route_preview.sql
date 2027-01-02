-- Read-only Admin preview of manufacturer territory routing configuration.
-- Purchase-order ownership and dispatch flows remain unchanged until separately integrated.
create or replace function public.preview_lokli_admin_manufacturer_distribution_route(
  p_manufacturer_organization_id uuid,
  p_postal_code text,
  p_sku_id uuid default null
) returns jsonb
language plpgsql stable security definer set search_path=''
as $function$
declare
  v_actor uuid:=auth.uid();
  v_result jsonb;
  v_brand_name text;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
  if not exists (
    select 1 from private.company_admin_grants g
    where g.user_id=v_actor and g.grant_status='active' and g.revoked_at is null
      and (g.staff_role='super_admin' or g.permissions @> array['platform.read']::text[])
  ) then raise exception 'Company Admin platform read permission required' using errcode='42501'; end if;
  if p_postal_code is null or p_postal_code !~ '^[0-9]{6}$' then
    raise exception 'Enter a valid six-digit PIN code' using errcode='22023';
  end if;
  if not exists (select 1 from private.manufacturer_profiles mp where mp.organization_id=p_manufacturer_organization_id) then
    raise exception 'Manufacturer profile not found' using errcode='P0002';
  end if;
  if p_sku_id is not null and not exists (
    select 1 from public.manufacturer_product_listings mpl
    join public.product_skus ps on ps.id=mpl.sku_id and ps.status='active'
    join public.products p on p.id=ps.product_id and p.status='active'
    where mpl.manufacturer_organization_id=p_manufacturer_organization_id
      and mpl.sku_id=p_sku_id and mpl.availability_status='active'
  ) then raise exception 'Selected SKU is not an active listing for this manufacturer' using errcode='22023'; end if;
  if p_sku_id is not null then
    select p.brand_name into v_brand_name from public.product_skus ps
    join public.products p on p.id=ps.product_id where ps.id=p_sku_id;
  end if;

  select jsonb_build_object(
    'postal_code',p_postal_code,
    'sku_id',p_sku_id,
    'matches',coalesce(jsonb_agg(jsonb_build_object(
      'territory_id',t.id,'territory_name',t.territory_name,'state',t.state,
      'district',t.district,'city',t.city,'distribution_model',t.distribution_model,
      'dispatch_responsibility',t.dispatch_responsibility,'allow_direct_exception',t.allow_direct_exception,
      'lead_time_days',t.lead_time_days,'minimum_order_value_paise',t.minimum_order_value_paise,
      'route_status',case
        when t.distribution_model='direct' then 'manufacturer_direct'
        when t.distribution_model='hybrid' and t.allow_direct_exception then 'direct_or_distributor'
        when coalesce(a.assignment_count,0)=0 then 'distributor_unassigned'
        else 'distributor_available'
      end,
      'distributors',coalesce(a.distributors,'[]'::jsonb)
    ) order by t.state,t.district,t.city,t.territory_name),'[]'::jsonb)
  ) into v_result
  from private.manufacturer_territories t
  left join lateral (
    select count(*) as assignment_count,
      jsonb_agg(jsonb_build_object(
        'organization_id',o.id,'name',o.name,'is_primary',a.is_primary,
        'is_exclusive',a.is_exclusive,'margin_percent',a.margin_percent,'payment_terms',a.payment_terms
      ) order by a.is_primary desc,o.name) as distributors
    from private.manufacturer_territory_distributor_assignments a
    join public.organizations o on o.id=a.distributor_organization_id
    where a.territory_id=t.id and a.manufacturer_organization_id=t.manufacturer_organization_id
      and a.assignment_status='active' and a.valid_from<=current_date
      and (a.valid_until is null or a.valid_until>=current_date)
      and (p_sku_id is null or cardinality(a.authorised_sku_ids)=0 or p_sku_id=any(a.authorised_sku_ids))
      and (p_sku_id is null or cardinality(a.authorised_brand_names)=0 or v_brand_name=any(a.authorised_brand_names))
  ) a on true
  where t.manufacturer_organization_id=p_manufacturer_organization_id
    and t.is_active and t.coverage_status='active'
    and t.effective_start_date<=current_date
    and (t.effective_end_date is null or t.effective_end_date>=current_date)
    and p_postal_code=any(t.postal_codes)
    and (
      p_sku_id is null
      or not exists (
        select 1 from private.manufacturer_territory_distributor_assignments ax
        where ax.territory_id=t.id and ax.assignment_status='active'
          and cardinality(ax.authorised_sku_ids)>0
      )
      or exists (
        select 1 from private.manufacturer_territory_distributor_assignments ax
        where ax.territory_id=t.id and ax.assignment_status='active'
          and (cardinality(ax.authorised_sku_ids)=0 or p_sku_id=any(ax.authorised_sku_ids))
      )
    );
  return v_result;
end;
$function$;
revoke all on function public.preview_lokli_admin_manufacturer_distribution_route(uuid,text,uuid) from public,anon;
grant execute on function public.preview_lokli_admin_manufacturer_distribution_route(uuid,text,uuid) to authenticated;
