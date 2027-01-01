create or replace function public.get_lokli_company_admin_store_onboarding_queue()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_result jsonb;
begin
  if v_actor is null or not private.has_platform_dispute_permission(v_actor, 'platform.stores.manage') then
    raise exception 'Company Admin store management permission required' using errcode = '42501';
  end if;

  with queue as (
    select
      s.id as store_id,
      s.name as store_name,
      s.store_code,
      o.id as organization_id,
      s.address_line1,
      s.address_line2,
      s.locality,
      s.city,
      s.state,
      s.postal_code,
      s.latitude,
      s.longitude,
      s.delivery_radius_km,
      s.status as store_status,
      s.created_at as store_created_at,
      o.name as organization_name,
      o.legal_name,
      o.gstin,
      o.status as organization_status,
      owner.user_id as owner_user_id,
      owner_profile.full_name as owner_name,
      owner_profile.phone as owner_phone,
      owner_auth.email as owner_email,
      coalesce(r.review_status, 'pending') as review_status,
      r.review_note,
      r.reviewed_at,
      r.reviewed_by,
      (owner.user_id is not null) as owner_verified,
      (nullif(btrim(coalesce(s.address_line1,'')), '') is not null
        and nullif(btrim(coalesce(s.city,'')), '') is not null
        and nullif(btrim(coalesce(s.postal_code,'')), '') is not null
        and s.latitude is not null and s.longitude is not null) as location_complete,
      (nullif(btrim(coalesce(o.legal_name,'')), '') is not null) as legal_name_provided,
      (nullif(btrim(coalesce(o.gstin,'')), '') is not null) as gstin_provided
    from public.organizations o
    left join public.stores s on s.organization_id = o.id
    left join private.company_store_onboarding_reviews r on r.store_id = s.id
    left join lateral (
      select om.user_id
      from public.organization_memberships om
      where om.organization_id = o.id
        and om.role = 'owner'
        and om.status = 'active'
      order by om.created_at asc
      limit 1
    ) owner on true
    left join public.profiles owner_profile on owner_profile.id = owner.user_id
    left join auth.users owner_auth on owner_auth.id = owner.user_id
    where o.organization_type = 'retailer'
      and (
        o.status = 'pending'
        or s.status = 'draft'
        or r.review_status in ('pending','in_review','changes_requested','rejected')
      )
  )
  select jsonb_build_object(
    'summary', jsonb_build_object(
      'total_queue', (select count(*)::integer from queue),
      'pending', (select count(*)::integer from queue where review_status = 'pending'),
      'in_review', (select count(*)::integer from queue where review_status = 'in_review'),
      'changes_requested', (select count(*)::integer from queue where review_status = 'changes_requested'),
      'rejected', (select count(*)::integer from queue where review_status = 'rejected'),
      'approved', (select count(*)::integer from private.company_store_onboarding_reviews where review_status = 'approved')
    ),
    'stores', coalesce((
      select jsonb_agg(to_jsonb(q) order by q.store_created_at desc nulls last, q.organization_id)
      from queue q
    ), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$function$;


revoke all on function public.get_lokli_company_admin_store_onboarding_queue() from public,anon;
grant execute on function public.get_lokli_company_admin_store_onboarding_queue() to authenticated;