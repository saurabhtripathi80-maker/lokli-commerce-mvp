create or replace function public.review_lokli_company_admin_store_onboarding(
  p_store_id uuid,
  p_action text,
  p_reason text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_store public.stores%rowtype;
  v_org public.organizations%rowtype;
  v_review private.company_store_onboarding_reviews%rowtype;
  v_before jsonb;
  v_after jsonb;
  v_owner_user_id uuid;
begin
  if v_actor is null or not private.has_platform_dispute_permission(v_actor, 'platform.stores.manage') then
    raise exception 'Company Admin store management permission required' using errcode = '42501';
  end if;
  if p_store_id is null or p_action not in ('start_review','request_changes','approve','reject') then
    raise exception 'Invalid store onboarding action' using errcode = '22023';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) < 5 or char_length(btrim(p_reason)) > 1000 then
    raise exception 'A review reason between 5 and 1000 characters is required' using errcode = '22023';
  end if;

  select * into v_store from public.stores where id = p_store_id for update;
  if not found then raise exception 'Store not found' using errcode = 'P0002'; end if;
  select * into v_org from public.organizations where id = v_store.organization_id for update;
  if not found or v_org.organization_type <> 'retailer' then
    raise exception 'Retailer organisation not found' using errcode = 'P0002';
  end if;

  insert into private.company_store_onboarding_reviews(organization_id,store_id)
  values(v_org.id,v_store.id)
  on conflict (store_id) do nothing;

  select * into v_review
  from private.company_store_onboarding_reviews
  where store_id = v_store.id
  for update;

  v_before := jsonb_build_object('organization',to_jsonb(v_org),'store',to_jsonb(v_store),'review',to_jsonb(v_review));

  if p_action = 'start_review' then
    if v_org.status <> 'pending' and v_store.status <> 'draft' then
      raise exception 'Only pending retailer organisations or draft store branches can enter onboarding review' using errcode='22023';
    end if;
    if v_review.review_status not in ('pending','changes_requested','rejected') then
      raise exception 'Only pending, returned or rejected applications can enter review' using errcode = '22023';
    end if;
    update private.company_store_onboarding_reviews
      set review_status='in_review',review_note=btrim(p_reason),reviewed_by=v_actor,
          reviewed_at=now(),updated_at=now()
      where store_id=v_store.id;
  elsif p_action = 'request_changes' then
    if v_review.review_status <> 'in_review' then
      raise exception 'Start review before requesting changes' using errcode = '22023';
    end if;
    update private.company_store_onboarding_reviews
      set review_status='changes_requested',review_note=btrim(p_reason),reviewed_by=v_actor,
          reviewed_at=now(),updated_at=now()
      where store_id=v_store.id;
  elsif p_action = 'reject' then
    if v_review.review_status <> 'in_review' then
      raise exception 'Start review before rejecting an application' using errcode = '22023';
    end if;
    update private.company_store_onboarding_reviews
      set review_status='rejected',review_note=btrim(p_reason),reviewed_by=v_actor,
          reviewed_at=now(),updated_at=now()
      where store_id=v_store.id;
  elsif p_action = 'approve' then
    if v_review.review_status <> 'in_review' then
      raise exception 'Start review before approving an application' using errcode = '22023';
    end if;
    select om.user_id into v_owner_user_id
    from public.organization_memberships om
    where om.organization_id=v_org.id and om.role='owner' and om.status='active'
    order by om.created_at asc limit 1;

    if v_org.status = 'suspended' then
      raise exception 'A suspended retailer organisation cannot be approved' using errcode='23514';
    end if;
    if v_store.status <> 'draft' then
      raise exception 'Only draft stores can be approved through onboarding' using errcode='23514';
    end if;
    if v_owner_user_id is null then
      raise exception 'An active verified owner membership is required before approval' using errcode='23514';
    end if;
    if nullif(btrim(coalesce(v_store.address_line1,'')),'') is null
      or nullif(btrim(coalesce(v_store.city,'')),'') is null
      or nullif(btrim(coalesce(v_store.postal_code,'')),'') is null
      or v_store.latitude is null or v_store.longitude is null then
      raise exception 'Complete store address, city, PIN code and map coordinates before approval' using errcode='23514';
    end if;

    update public.organizations set status='active',updated_at=now()
      where id=v_org.id and status in ('pending','active');
    update public.stores set status='active',updated_at=now()
      where id=v_store.id and status='draft';
    update private.company_store_onboarding_reviews
      set review_status='approved',review_note=btrim(p_reason),reviewed_by=v_actor,
          reviewed_at=now(),updated_at=now()
      where store_id=v_store.id;
  end if;

  select * into v_org from public.organizations where id=v_org.id;
  select * into v_store from public.stores where id=v_store.id;
  select * into v_review from private.company_store_onboarding_reviews where store_id=v_store.id;
  v_after := jsonb_build_object('organization',to_jsonb(v_org),'store',to_jsonb(v_store),'review',to_jsonb(v_review));

  insert into private.company_admin_audit_events(actor_user_id,action,reason,before_state,after_state)
  values(v_actor,'company_admin.store.onboarding_'||p_action,btrim(p_reason),v_before,v_after);

  return jsonb_build_object(
    'store_id',v_store.id,
    'organization_id',v_org.id,
    'review_status',v_review.review_status,
    'store_status',v_store.status,
    'organization_status',v_org.status
  );
end;
$function$;
revoke all on function public.review_lokli_company_admin_store_onboarding(uuid,text,text) from public,anon;
grant execute on function public.review_lokli_company_admin_store_onboarding(uuid,text,text) to authenticated;
