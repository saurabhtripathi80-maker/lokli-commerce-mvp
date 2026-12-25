-- Post-onboarding, district-level manufacturer distribution configuration.
-- Extends the existing manufacturer territory model; preserves existing territory IDs,
-- supplier identities, catalogue listings and procurement history.

alter table private.manufacturer_territories
  add column if not exists district text,
  add column if not exists locality text,
  add column if not exists tehsil_block text,
  add column if not exists coverage_status text not null default 'active',
  add column if not exists distribution_model text not null default 'direct',
  add column if not exists dispatch_responsibility text not null default 'self_dispatch',
  add column if not exists effective_start_date date not null default current_date,
  add column if not exists effective_end_date date,
  add column if not exists allow_direct_exception boolean not null default false;

do $$
begin
  if not exists (select 1 from pg_constraint where conrelid='private.manufacturer_territories'::regclass and conname='manufacturer_territories_coverage_status_check') then
    alter table private.manufacturer_territories add constraint manufacturer_territories_coverage_status_check
      check (coverage_status in ('active','suspended','planned','expired'));
  end if;
  if not exists (select 1 from pg_constraint where conrelid='private.manufacturer_territories'::regclass and conname='manufacturer_territories_distribution_model_check') then
    alter table private.manufacturer_territories add constraint manufacturer_territories_distribution_model_check
      check (distribution_model in ('direct','distributor','hybrid','admin_controlled'));
  end if;
  if not exists (select 1 from pg_constraint where conrelid='private.manufacturer_territories'::regclass and conname='manufacturer_territories_dispatch_responsibility_check') then
    alter table private.manufacturer_territories add constraint manufacturer_territories_dispatch_responsibility_check
      check (dispatch_responsibility in ('self_dispatch','assigned_distributor','either_per_order'));
  end if;
  if not exists (select 1 from pg_constraint where conrelid='private.manufacturer_territories'::regclass and conname='manufacturer_territories_effective_dates_check') then
    alter table private.manufacturer_territories add constraint manufacturer_territories_effective_dates_check
      check (effective_end_date is null or effective_end_date >= effective_start_date);
  end if;
end $$;

create index if not exists manufacturer_territories_district_coverage_idx
  on private.manufacturer_territories(manufacturer_organization_id,state,district,city)
  where is_active;

create unique index if not exists manufacturer_territories_id_manufacturer_uidx
  on private.manufacturer_territories(id,manufacturer_organization_id);

create table if not exists private.manufacturer_territory_distributor_assignments (
  id uuid primary key default gen_random_uuid(),
  manufacturer_organization_id uuid not null references public.organizations(id) on delete cascade,
  territory_id uuid not null references private.manufacturer_territories(id) on delete cascade,
  distributor_organization_id uuid not null references public.organizations(id),
  assignment_status text not null default 'active'
    check (assignment_status in ('active','suspended','terminated')),
  is_primary boolean not null default false,
  is_exclusive boolean not null default false,
  authorised_brand_names text[] not null default '{}',
  authorised_sku_ids uuid[] not null default '{}',
  margin_percent numeric not null default 0 check (margin_percent between 0 and 100),
  payment_terms text,
  valid_from date not null default current_date,
  valid_until date,
  created_by uuid not null,
  updated_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (valid_until is null or valid_until >= valid_from)
);

create unique index if not exists manufacturer_territory_distributor_pair_active_uidx
  on private.manufacturer_territory_distributor_assignments(territory_id,distributor_organization_id)
  where assignment_status='active';
create index if not exists manufacturer_territory_distributor_active_idx
  on private.manufacturer_territory_distributor_assignments(distributor_organization_id,assignment_status,territory_id);
create unique index if not exists manufacturer_territory_one_primary_distributor_uidx
  on private.manufacturer_territory_distributor_assignments(territory_id)
  where assignment_status='active' and is_primary;

revoke all on private.manufacturer_territory_distributor_assignments from public,anon,authenticated;

create or replace function public.get_lokli_admin_manufacturer_distribution_config(
  p_manufacturer_organization_id uuid
) returns jsonb
language plpgsql stable security definer set search_path=''
as $function$
declare v_actor uuid:=auth.uid(); v_result jsonb;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
  if not exists (
    select 1 from private.company_admin_grants g
    where g.user_id=v_actor and g.grant_status='active' and g.revoked_at is null
      and (g.staff_role='super_admin' or g.permissions @> array['platform.read']::text[])
  ) then raise exception 'Company Admin platform read permission required' using errcode='42501'; end if;
  if not exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=p_manufacturer_organization_id) then
    raise exception 'Manufacturer profile not found' using errcode='P0002';
  end if;

  select jsonb_build_object(
    'territories',coalesce((
      select jsonb_agg(
        to_jsonb(t)||jsonb_build_object(
          'assignments',coalesce((
            select jsonb_agg(
              to_jsonb(a)||jsonb_build_object('distributor_name',o.name,'distributor_status',o.status)
              order by a.is_primary desc,o.name
            )
            from private.manufacturer_territory_distributor_assignments a
            join public.organizations o on o.id=a.distributor_organization_id
            where a.territory_id=t.id and a.manufacturer_organization_id=p_manufacturer_organization_id
          ),'[]'::jsonb)
        ) order by t.state,t.district,t.city,t.territory_name
      )
      from private.manufacturer_territories t
      where t.manufacturer_organization_id=p_manufacturer_organization_id
    ),'[]'::jsonb),
    'eligible_distributors',coalesce((
      select jsonb_agg(jsonb_build_object('id',o.id,'name',o.name,'legal_name',o.legal_name,'gstin',o.gstin)
                       order by o.name)
      from public.organizations o
      where o.organization_type='supplier' and o.status='active'
        and not exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=o.id)
    ),'[]'::jsonb)
  ) into v_result;
  return v_result;
end;
$function$;

create or replace function public.manage_lokli_admin_manufacturer_distribution(
  p_manufacturer_organization_id uuid,
  p_action text,
  p_payload jsonb
) returns jsonb
language plpgsql security definer set search_path=''
as $function$
declare
  v_actor uuid:=auth.uid();
  v_territory_id uuid;
  v_assignment_id uuid;
  v_distributor_id uuid;
  v_before jsonb;
  v_after jsonb;
  v_reason text:=btrim(coalesce(p_payload->>'reason',''));
  v_model text;
  v_status text;
  v_result jsonb;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
  if not exists (
    select 1 from private.company_admin_grants g
    where g.user_id=v_actor and g.grant_status='active' and g.revoked_at is null
      and (g.staff_role='super_admin' or g.permissions @> array['platform.manage']::text[])
  ) then raise exception 'Company Admin platform management permission required' using errcode='42501'; end if;
  if not exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=p_manufacturer_organization_id) then
    raise exception 'Manufacturer profile not found' using errcode='P0002';
  end if;
  if jsonb_typeof(coalesce(p_payload,'{}'::jsonb))<>'object' then
    raise exception 'Payload must be a JSON object' using errcode='22023';
  end if;
  if length(v_reason)<5 or length(v_reason)>1000 then
    raise exception 'A change reason between 5 and 1000 characters is required' using errcode='22023';
  end if;

  if p_action='create_territory' then
    if nullif(btrim(p_payload->>'territory_name'),'') is null or nullif(btrim(p_payload->>'state'),'') is null then
      raise exception 'Territory name and state are required' using errcode='22023';
    end if;
    if exists(select 1 from jsonb_array_elements_text(coalesce(p_payload->'postal_codes','[]'::jsonb)) as x(pin)
              where pin !~ '^[0-9]{6}) then
      raise exception 'Every PIN code must contain exactly six digits' using errcode='22023';
    end if;
    v_model:=coalesce(p_payload->>'distribution_model','direct');
    if v_model not in ('direct','distributor','hybrid','admin_controlled') then raise exception 'Invalid distribution model' using errcode='22023'; end if;
    insert into private.manufacturer_territories(
      manufacturer_organization_id,territory_name,state,district,city,tehsil_block,locality,postal_codes,
      delivery_days,warehouse_id,lead_time_days,minimum_order_value_paise,is_active,coverage_status,
      distribution_model,dispatch_responsibility,effective_start_date,effective_end_date,allow_direct_exception,created_by
    ) values (
      p_manufacturer_organization_id,btrim(p_payload->>'territory_name'),btrim(p_payload->>'state'),
      nullif(btrim(p_payload->>'district'),''),nullif(btrim(p_payload->>'city'),''),
      nullif(btrim(p_payload->>'tehsil_block'),''),nullif(btrim(p_payload->>'locality'),''),
      coalesce(array(select jsonb_array_elements_text(coalesce(p_payload->'postal_codes','[]'::jsonb))),'{}'),
      coalesce(array(select jsonb_array_elements_text(coalesce(p_payload->'delivery_days','[]'::jsonb))),'{}'),
      nullif(p_payload->>'warehouse_id','')::uuid,coalesce((p_payload->>'lead_time_days')::int,1),
      coalesce((p_payload->>'minimum_order_value_paise')::bigint,0),
      coalesce((p_payload->>'coverage_status')='active',true),
      coalesce(p_payload->>'coverage_status','active'),v_model,
      coalesce(p_payload->>'dispatch_responsibility','self_dispatch'),
      coalesce(nullif(p_payload->>'effective_start_date','')::date,current_date),
      nullif(p_payload->>'effective_end_date','')::date,
      coalesce((p_payload->>'allow_direct_exception')::boolean,false),v_actor
    ) returning id into v_territory_id;
    select to_jsonb(t) into v_after from private.manufacturer_territories t where t.id=v_territory_id;
    v_result:=jsonb_build_object('territory_id',v_territory_id,'status','created');

  elsif p_action='update_territory' then
    v_territory_id:=(p_payload->>'territory_id')::uuid;
    select to_jsonb(t) into v_before from private.manufacturer_territories t
      where t.id=v_territory_id and t.manufacturer_organization_id=p_manufacturer_organization_id for update;
    if v_before is null then raise exception 'Territory not found for this manufacturer' using errcode='P0002'; end if;
    if p_payload ? 'distribution_model' then
      v_model:=p_payload->>'distribution_model';
      if v_model not in ('direct','distributor','hybrid','admin_controlled') then raise exception 'Invalid distribution model' using errcode='22023'; end if;
      if v_model='direct' and exists(select 1 from private.manufacturer_territory_distributor_assignments a where a.territory_id=v_territory_id and a.assignment_status='active') then
        raise exception 'Suspend or terminate active distributor assignments before converting this territory to direct distribution' using errcode='22023';
      end if;
      if v_model='distributor' and not exists(select 1 from private.manufacturer_territory_distributor_assignments a where a.territory_id=v_territory_id and a.assignment_status='active') then
        raise exception 'Assign at least one active distributor before selecting distributor-only distribution' using errcode='22023';
      end if;
    end if;
    if exists(select 1 from jsonb_array_elements_text(coalesce(p_payload->'postal_codes','[]'::jsonb)) as x(pin) where pin !~ '^[0-9]{6}) then
      raise exception 'Every PIN code must contain exactly six digits' using errcode='22023';
    end if;
    update private.manufacturer_territories set
      territory_name=coalesce(nullif(btrim(p_payload->>'territory_name'),''),territory_name),
      state=coalesce(nullif(btrim(p_payload->>'state'),''),state),
      district=case when p_payload ? 'district' then nullif(btrim(p_payload->>'district'),'') else district end,
      city=case when p_payload ? 'city' then nullif(btrim(p_payload->>'city'),'') else city end,
      tehsil_block=case when p_payload ? 'tehsil_block' then nullif(btrim(p_payload->>'tehsil_block'),'') else tehsil_block end,
      locality=case when p_payload ? 'locality' then nullif(btrim(p_payload->>'locality'),'') else locality end,
      postal_codes=case when p_payload ? 'postal_codes' then coalesce(array(select jsonb_array_elements_text(p_payload->'postal_codes')),'{}') else postal_codes end,
      coverage_status=coalesce(p_payload->>'coverage_status',coverage_status),
      is_active=coalesce(p_payload->>'coverage_status',coverage_status)='active',
      distribution_model=coalesce(p_payload->>'distribution_model',distribution_model),
      dispatch_responsibility=coalesce(p_payload->>'dispatch_responsibility',dispatch_responsibility),
      effective_start_date=coalesce(nullif(p_payload->>'effective_start_date','')::date,effective_start_date),
      effective_end_date=case when p_payload ? 'effective_end_date' then nullif(p_payload->>'effective_end_date','')::date else effective_end_date end,
      allow_direct_exception=coalesce((p_payload->>'allow_direct_exception')::boolean,allow_direct_exception),
      lead_time_days=coalesce((p_payload->>'lead_time_days')::int,lead_time_days),
      minimum_order_value_paise=coalesce((p_payload->>'minimum_order_value_paise')::bigint,minimum_order_value_paise),
      updated_at=now()
    where id=v_territory_id and manufacturer_organization_id=p_manufacturer_organization_id;
    select to_jsonb(t) into v_after from private.manufacturer_territories t where t.id=v_territory_id;
    v_result:=jsonb_build_object('territory_id',v_territory_id,'status','updated');

  elsif p_action='assign_distributor' then
    v_territory_id:=(p_payload->>'territory_id')::uuid;
    v_distributor_id:=(p_payload->>'distributor_organization_id')::uuid;
    perform 1 from private.manufacturer_territories t
      where t.id=v_territory_id and t.manufacturer_organization_id=p_manufacturer_organization_id
        and t.coverage_status='active' for update;
    if not found then raise exception 'Active territory not found for this manufacturer' using errcode='P0002'; end if;
    select distribution_model into v_model from private.manufacturer_territories where id=v_territory_id;
    if v_model not in ('distributor','hybrid','admin_controlled') then
      raise exception 'Change the territory distribution model to distributor, hybrid or admin-controlled before assigning a distributor' using errcode='22023';
    end if;
    if not exists(select 1 from public.organizations o where o.id=v_distributor_id and o.organization_type='supplier' and o.status='active')
       or exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=v_distributor_id) then
      raise exception 'Select an active, approved Supplier organisation; manufacturer-only accounts cannot be assigned as distributors' using errcode='22023';
    end if;
    if coalesce((p_payload->>'is_exclusive')::boolean,false) and exists(
      select 1 from private.manufacturer_territory_distributor_assignments a
      where a.territory_id=v_territory_id and a.assignment_status='active'
        and a.distributor_organization_id<>v_distributor_id
    ) then raise exception 'An exclusive distributor assignment cannot coexist with another active distributor' using errcode='23505'; end if;
    if exists(
      select 1 from private.manufacturer_territory_distributor_assignments a
      where a.territory_id=v_territory_id and a.assignment_status='active' and a.is_exclusive
        and a.distributor_organization_id<>v_distributor_id
    ) then raise exception 'An existing exclusive distributor assignment prevents another active assignment' using errcode='23505'; end if;
    if coalesce((p_payload->>'is_primary')::boolean,false) then
      update private.manufacturer_territory_distributor_assignments set is_primary=false,updated_by=v_actor,updated_at=now()
      where territory_id=v_territory_id and assignment_status='active';
    end if;
    insert into private.manufacturer_territory_distributor_assignments(
      manufacturer_organization_id,territory_id,distributor_organization_id,assignment_status,is_primary,is_exclusive,
      authorised_brand_names,authorised_sku_ids,margin_percent,payment_terms,valid_from,valid_until,created_by,updated_by
    ) values (
      p_manufacturer_organization_id,v_territory_id,v_distributor_id,'active',
      coalesce((p_payload->>'is_primary')::boolean,false),coalesce((p_payload->>'is_exclusive')::boolean,false),
      coalesce(array(select jsonb_array_elements_text(coalesce(p_payload->'authorised_brand_names','[]'::jsonb))),'{}'),
      coalesce(array(select jsonb_array_elements_text(coalesce(p_payload->'authorised_sku_ids','[]'::jsonb))::uuid),'{}'),
      coalesce((p_payload->>'margin_percent')::numeric,0),nullif(btrim(p_payload->>'payment_terms'),''),
      coalesce(nullif(p_payload->>'valid_from','')::date,current_date),nullif(p_payload->>'valid_until','')::date,v_actor,v_actor
    ) returning id into v_assignment_id;
    select to_jsonb(a) into v_after from private.manufacturer_territory_distributor_assignments a where a.id=v_assignment_id;
    v_result:=jsonb_build_object('assignment_id',v_assignment_id,'status','assigned');

  elsif p_action='update_assignment' then
    v_assignment_id:=(p_payload->>'assignment_id')::uuid;
    select to_jsonb(a) into v_before from private.manufacturer_territory_distributor_assignments a
      where a.id=v_assignment_id and a.manufacturer_organization_id=p_manufacturer_organization_id for update;
    if v_before is null then raise exception 'Distributor assignment not found' using errcode='P0002'; end if;
    v_status:=coalesce(p_payload->>'assignment_status','active');
    if v_status not in ('active','suspended','terminated') then raise exception 'Invalid distributor assignment status' using errcode='22023'; end if;
    if v_status='active' and coalesce((p_payload->>'is_exclusive')::boolean,false) and exists(
      select 1 from private.manufacturer_territory_distributor_assignments a
      where a.territory_id=(v_before->>'territory_id')::uuid and a.assignment_status='active' and a.id<>v_assignment_id
    ) then raise exception 'An exclusive distributor assignment cannot coexist with another active distributor' using errcode='23505'; end if;
    if v_status='active' and exists(
      select 1 from private.manufacturer_territory_distributor_assignments a
      where a.territory_id=(v_before->>'territory_id')::uuid and a.assignment_status='active' and a.is_exclusive and a.id<>v_assignment_id
    ) then raise exception 'An existing exclusive distributor assignment prevents reactivation' using errcode='23505'; end if;
    if v_status='active' and coalesce((p_payload->>'is_primary')::boolean,false) then
      update private.manufacturer_territory_distributor_assignments set is_primary=false,updated_by=v_actor,updated_at=now()
      where territory_id=(v_before->>'territory_id')::uuid and assignment_status='active' and id<>v_assignment_id;
    end if;
    update private.manufacturer_territory_distributor_assignments set
      assignment_status=v_status,
      is_primary=case when v_status='active' then coalesce((p_payload->>'is_primary')::boolean,is_primary) else false end,
      is_exclusive=coalesce((p_payload->>'is_exclusive')::boolean,is_exclusive),
      margin_percent=coalesce((p_payload->>'margin_percent')::numeric,margin_percent),
      payment_terms=case when p_payload ? 'payment_terms' then nullif(btrim(p_payload->>'payment_terms'),'') else payment_terms end,
      valid_from=coalesce(nullif(p_payload->>'valid_from','')::date,valid_from),
      valid_until=case when p_payload ? 'valid_until' then nullif(p_payload->>'valid_until','')::date else valid_until end,
      updated_by=v_actor,updated_at=now()
    where id=v_assignment_id and manufacturer_organization_id=p_manufacturer_organization_id;
    select to_jsonb(a) into v_after from private.manufacturer_territory_distributor_assignments a where a.id=v_assignment_id;
    v_result:=jsonb_build_object('assignment_id',v_assignment_id,'status',v_status);

  else
    raise exception 'Unsupported distribution configuration action: %',p_action using errcode='22023';
  end if;

  insert into private.company_admin_audit_events(actor_user_id,target_user_id,action,reason,before_state,after_state)
  values(v_actor,null,'company_admin.manufacturer_distribution.'||p_action,
    v_reason,v_before,v_after||jsonb_build_object('manufacturer_organization_id',p_manufacturer_organization_id,'result',v_result));
  return v_result;
end;
$function$;

revoke all on function public.get_lokli_admin_manufacturer_distribution_config(uuid) from public,anon;
grant execute on function public.get_lokli_admin_manufacturer_distribution_config(uuid) to authenticated;
revoke all on function public.manage_lokli_admin_manufacturer_distribution(uuid,text,jsonb) from public,anon;
grant execute on function public.manage_lokli_admin_manufacturer_distribution(uuid,text,jsonb) to authenticated;
) then
      raise exception 'Every PIN code must contain exactly six digits' using errcode='22023';
    end if;
    v_model:=coalesce(p_payload->>'distribution_model','direct');
    if v_model not in ('direct','distributor','hybrid','admin_controlled') then raise exception 'Invalid distribution model' using errcode='22023'; end if;
    insert into private.manufacturer_territories(
      manufacturer_organization_id,territory_name,state,district,city,tehsil_block,locality,postal_codes,
      delivery_days,warehouse_id,lead_time_days,minimum_order_value_paise,is_active,coverage_status,
      distribution_model,dispatch_responsibility,effective_start_date,effective_end_date,allow_direct_exception,created_by
    ) values (
      p_manufacturer_organization_id,btrim(p_payload->>'territory_name'),btrim(p_payload->>'state'),
      nullif(btrim(p_payload->>'district'),''),nullif(btrim(p_payload->>'city'),''),
      nullif(btrim(p_payload->>'tehsil_block'),''),nullif(btrim(p_payload->>'locality'),''),
      coalesce(array(select jsonb_array_elements_text(coalesce(p_payload->'postal_codes','[]'::jsonb))),'{}'),
      coalesce(array(select jsonb_array_elements_text(coalesce(p_payload->'delivery_days','[]'::jsonb))),'{}'),
      nullif(p_payload->>'warehouse_id','')::uuid,coalesce((p_payload->>'lead_time_days')::int,1),
      coalesce((p_payload->>'minimum_order_value_paise')::bigint,0),
      coalesce((p_payload->>'coverage_status')='active',true),
      coalesce(p_payload->>'coverage_status','active'),v_model,
      coalesce(p_payload->>'dispatch_responsibility','self_dispatch'),
      coalesce(nullif(p_payload->>'effective_start_date','')::date,current_date),
      nullif(p_payload->>'effective_end_date','')::date,
      coalesce((p_payload->>'allow_direct_exception')::boolean,false),v_actor
    ) returning id into v_territory_id;
    select to_jsonb(t) into v_after from private.manufacturer_territories t where t.id=v_territory_id;
    v_result:=jsonb_build_object('territory_id',v_territory_id,'status','created');

  elsif p_action='update_territory' then
    v_territory_id:=(p_payload->>'territory_id')::uuid;
    select to_jsonb(t) into v_before from private.manufacturer_territories t
      where t.id=v_territory_id and t.manufacturer_organization_id=p_manufacturer_organization_id for update;
    if v_before is null then raise exception 'Territory not found for this manufacturer' using errcode='P0002'; end if;
    if p_payload ? 'distribution_model' then
      v_model:=p_payload->>'distribution_model';
      if v_model not in ('direct','distributor','hybrid','admin_controlled') then raise exception 'Invalid distribution model' using errcode='22023'; end if;
      if v_model='direct' and exists(select 1 from private.manufacturer_territory_distributor_assignments a where a.territory_id=v_territory_id and a.assignment_status='active') then
        raise exception 'Suspend or terminate active distributor assignments before converting this territory to direct distribution' using errcode='22023';
      end if;
      if v_model='distributor' and not exists(select 1 from private.manufacturer_territory_distributor_assignments a where a.territory_id=v_territory_id and a.assignment_status='active') then
        raise exception 'Assign at least one active distributor before selecting distributor-only distribution' using errcode='22023';
      end if;
    end if;
    if exists(select 1 from jsonb_array_elements_text(coalesce(p_payload->'postal_codes','[]'::jsonb)) as x(pin) where pin !~ '^[0-9]{6}) then
      raise exception 'Every PIN code must contain exactly six digits' using errcode='22023';
    end if;
    update private.manufacturer_territories set
      territory_name=coalesce(nullif(btrim(p_payload->>'territory_name'),''),territory_name),
      state=coalesce(nullif(btrim(p_payload->>'state'),''),state),
      district=case when p_payload ? 'district' then nullif(btrim(p_payload->>'district'),'') else district end,
      city=case when p_payload ? 'city' then nullif(btrim(p_payload->>'city'),'') else city end,
      tehsil_block=case when p_payload ? 'tehsil_block' then nullif(btrim(p_payload->>'tehsil_block'),'') else tehsil_block end,
      locality=case when p_payload ? 'locality' then nullif(btrim(p_payload->>'locality'),'') else locality end,
      postal_codes=case when p_payload ? 'postal_codes' then coalesce(array(select jsonb_array_elements_text(p_payload->'postal_codes')),'{}') else postal_codes end,
      coverage_status=coalesce(p_payload->>'coverage_status',coverage_status),
      is_active=coalesce(p_payload->>'coverage_status',coverage_status)='active',
      distribution_model=coalesce(p_payload->>'distribution_model',distribution_model),
      dispatch_responsibility=coalesce(p_payload->>'dispatch_responsibility',dispatch_responsibility),
      effective_start_date=coalesce(nullif(p_payload->>'effective_start_date','')::date,effective_start_date),
      effective_end_date=case when p_payload ? 'effective_end_date' then nullif(p_payload->>'effective_end_date','')::date else effective_end_date end,
      allow_direct_exception=coalesce((p_payload->>'allow_direct_exception')::boolean,allow_direct_exception),
      lead_time_days=coalesce((p_payload->>'lead_time_days')::int,lead_time_days),
      minimum_order_value_paise=coalesce((p_payload->>'minimum_order_value_paise')::bigint,minimum_order_value_paise),
      updated_at=now()
    where id=v_territory_id and manufacturer_organization_id=p_manufacturer_organization_id;
    select to_jsonb(t) into v_after from private.manufacturer_territories t where t.id=v_territory_id;
    v_result:=jsonb_build_object('territory_id',v_territory_id,'status','updated');

  elsif p_action='assign_distributor' then
    v_territory_id:=(p_payload->>'territory_id')::uuid;
    v_distributor_id:=(p_payload->>'distributor_organization_id')::uuid;
    perform 1 from private.manufacturer_territories t
      where t.id=v_territory_id and t.manufacturer_organization_id=p_manufacturer_organization_id
        and t.coverage_status='active' for update;
    if not found then raise exception 'Active territory not found for this manufacturer' using errcode='P0002'; end if;
    select distribution_model into v_model from private.manufacturer_territories where id=v_territory_id;
    if v_model not in ('distributor','hybrid','admin_controlled') then
      raise exception 'Change the territory distribution model to distributor, hybrid or admin-controlled before assigning a distributor' using errcode='22023';
    end if;
    if not exists(select 1 from public.organizations o where o.id=v_distributor_id and o.organization_type='supplier' and o.status='active')
       or exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=v_distributor_id) then
      raise exception 'Select an active, approved Supplier organisation; manufacturer-only accounts cannot be assigned as distributors' using errcode='22023';
    end if;
    if coalesce((p_payload->>'is_exclusive')::boolean,false) and exists(
      select 1 from private.manufacturer_territory_distributor_assignments a
      where a.territory_id=v_territory_id and a.assignment_status='active'
        and a.distributor_organization_id<>v_distributor_id
    ) then raise exception 'An exclusive distributor assignment cannot coexist with another active distributor' using errcode='23505'; end if;
    if exists(
      select 1 from private.manufacturer_territory_distributor_assignments a
      where a.territory_id=v_territory_id and a.assignment_status='active' and a.is_exclusive
        and a.distributor_organization_id<>v_distributor_id
    ) then raise exception 'An existing exclusive distributor assignment prevents another active assignment' using errcode='23505'; end if;
    if coalesce((p_payload->>'is_primary')::boolean,false) then
      update private.manufacturer_territory_distributor_assignments set is_primary=false,updated_by=v_actor,updated_at=now()
      where territory_id=v_territory_id and assignment_status='active';
    end if;
    insert into private.manufacturer_territory_distributor_assignments(
      manufacturer_organization_id,territory_id,distributor_organization_id,assignment_status,is_primary,is_exclusive,
      authorised_brand_names,authorised_sku_ids,margin_percent,payment_terms,valid_from,valid_until,created_by,updated_by
    ) values (
      p_manufacturer_organization_id,v_territory_id,v_distributor_id,'active',
      coalesce((p_payload->>'is_primary')::boolean,false),coalesce((p_payload->>'is_exclusive')::boolean,false),
      coalesce(array(select jsonb_array_elements_text(coalesce(p_payload->'authorised_brand_names','[]'::jsonb))),'{}'),
      coalesce(array(select jsonb_array_elements_text(coalesce(p_payload->'authorised_sku_ids','[]'::jsonb))::uuid),'{}'),
      coalesce((p_payload->>'margin_percent')::numeric,0),nullif(btrim(p_payload->>'payment_terms'),''),
      coalesce(nullif(p_payload->>'valid_from','')::date,current_date),nullif(p_payload->>'valid_until','')::date,v_actor,v_actor
    ) returning id into v_assignment_id;
    select to_jsonb(a) into v_after from private.manufacturer_territory_distributor_assignments a where a.id=v_assignment_id;
    v_result:=jsonb_build_object('assignment_id',v_assignment_id,'status','assigned');

  elsif p_action='update_assignment' then
    v_assignment_id:=(p_payload->>'assignment_id')::uuid;
    select to_jsonb(a) into v_before from private.manufacturer_territory_distributor_assignments a
      where a.id=v_assignment_id and a.manufacturer_organization_id=p_manufacturer_organization_id for update;
    if v_before is null then raise exception 'Distributor assignment not found' using errcode='P0002'; end if;
    v_status:=coalesce(p_payload->>'assignment_status','active');
    if v_status not in ('active','suspended','terminated') then raise exception 'Invalid distributor assignment status' using errcode='22023'; end if;
    if v_status='active' and coalesce((p_payload->>'is_primary')::boolean,false) then
      update private.manufacturer_territory_distributor_assignments set is_primary=false,updated_by=v_actor,updated_at=now()
      where territory_id=(v_before->>'territory_id')::uuid and assignment_status='active' and id<>v_assignment_id;
    end if;
    update private.manufacturer_territory_distributor_assignments set
      assignment_status=v_status,
      is_primary=case when v_status='active' then coalesce((p_payload->>'is_primary')::boolean,is_primary) else false end,
      is_exclusive=coalesce((p_payload->>'is_exclusive')::boolean,is_exclusive),
      margin_percent=coalesce((p_payload->>'margin_percent')::numeric,margin_percent),
      payment_terms=case when p_payload ? 'payment_terms' then nullif(btrim(p_payload->>'payment_terms'),'') else payment_terms end,
      valid_from=coalesce(nullif(p_payload->>'valid_from','')::date,valid_from),
      valid_until=case when p_payload ? 'valid_until' then nullif(p_payload->>'valid_until','')::date else valid_until end,
      updated_by=v_actor,updated_at=now()
    where id=v_assignment_id and manufacturer_organization_id=p_manufacturer_organization_id;
    select to_jsonb(a) into v_after from private.manufacturer_territory_distributor_assignments a where a.id=v_assignment_id;
    v_result:=jsonb_build_object('assignment_id',v_assignment_id,'status',v_status);

  else
    raise exception 'Unsupported distribution configuration action: %',p_action using errcode='22023';
  end if;

  insert into private.company_admin_audit_events(actor_user_id,target_user_id,action,reason,before_state,after_state)
  values(v_actor,null,'company_admin.manufacturer_distribution.'||p_action,
    v_reason,v_before,v_after||jsonb_build_object('manufacturer_organization_id',p_manufacturer_organization_id,'result',v_result));
  return v_result;
end;
$function$;

revoke all on function public.get_lokli_admin_manufacturer_distribution_config(uuid) from public,anon;
grant execute on function public.get_lokli_admin_manufacturer_distribution_config(uuid) to authenticated;
revoke all on function public.manage_lokli_admin_manufacturer_distribution(uuid,text,jsonb) from public,anon;
grant execute on function public.manage_lokli_admin_manufacturer_distribution(uuid,text,jsonb) to authenticated;
) then
      raise exception 'Every PIN code must contain exactly six digits' using errcode='22023';
    end if;
    update private.manufacturer_territories set
      territory_name=coalesce(nullif(btrim(p_payload->>'territory_name'),''),territory_name),
      state=coalesce(nullif(btrim(p_payload->>'state'),''),state),
      district=case when p_payload ? 'district' then nullif(btrim(p_payload->>'district'),'') else district end,
      city=case when p_payload ? 'city' then nullif(btrim(p_payload->>'city'),'') else city end,
      tehsil_block=case when p_payload ? 'tehsil_block' then nullif(btrim(p_payload->>'tehsil_block'),'') else tehsil_block end,
      locality=case when p_payload ? 'locality' then nullif(btrim(p_payload->>'locality'),'') else locality end,
      postal_codes=case when p_payload ? 'postal_codes' then coalesce(array(select jsonb_array_elements_text(p_payload->'postal_codes')),'{}') else postal_codes end,
      coverage_status=coalesce(p_payload->>'coverage_status',coverage_status),
      is_active=coalesce(p_payload->>'coverage_status',coverage_status)='active',
      distribution_model=coalesce(p_payload->>'distribution_model',distribution_model),
      dispatch_responsibility=coalesce(p_payload->>'dispatch_responsibility',dispatch_responsibility),
      effective_start_date=coalesce(nullif(p_payload->>'effective_start_date','')::date,effective_start_date),
      effective_end_date=case when p_payload ? 'effective_end_date' then nullif(p_payload->>'effective_end_date','')::date else effective_end_date end,
      allow_direct_exception=coalesce((p_payload->>'allow_direct_exception')::boolean,allow_direct_exception),
      lead_time_days=coalesce((p_payload->>'lead_time_days')::int,lead_time_days),
      minimum_order_value_paise=coalesce((p_payload->>'minimum_order_value_paise')::bigint,minimum_order_value_paise),
      updated_at=now()
    where id=v_territory_id and manufacturer_organization_id=p_manufacturer_organization_id;
    select to_jsonb(t) into v_after from private.manufacturer_territories t where t.id=v_territory_id;
    v_result:=jsonb_build_object('territory_id',v_territory_id,'status','updated');

  elsif p_action='assign_distributor' then
    v_territory_id:=(p_payload->>'territory_id')::uuid;
    v_distributor_id:=(p_payload->>'distributor_organization_id')::uuid;
    perform 1 from private.manufacturer_territories t
      where t.id=v_territory_id and t.manufacturer_organization_id=p_manufacturer_organization_id
        and t.coverage_status='active' for update;
    if not found then raise exception 'Active territory not found for this manufacturer' using errcode='P0002'; end if;
    select distribution_model into v_model from private.manufacturer_territories where id=v_territory_id;
    if v_model not in ('distributor','hybrid','admin_controlled') then
      raise exception 'Change the territory distribution model to distributor, hybrid or admin-controlled before assigning a distributor' using errcode='22023';
    end if;
    if not exists(select 1 from public.organizations o where o.id=v_distributor_id and o.organization_type='supplier' and o.status='active')
       or exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=v_distributor_id) then
      raise exception 'Select an active, approved Supplier organisation; manufacturer-only accounts cannot be assigned as distributors' using errcode='22023';
    end if;
    if coalesce((p_payload->>'is_exclusive')::boolean,false) and exists(
      select 1 from private.manufacturer_territory_distributor_assignments a
      where a.territory_id=v_territory_id and a.assignment_status='active'
        and a.distributor_organization_id<>v_distributor_id
    ) then raise exception 'An exclusive distributor assignment cannot coexist with another active distributor' using errcode='23505'; end if;
    if exists(
      select 1 from private.manufacturer_territory_distributor_assignments a
      where a.territory_id=v_territory_id and a.assignment_status='active' and a.is_exclusive
        and a.distributor_organization_id<>v_distributor_id
    ) then raise exception 'An existing exclusive distributor assignment prevents another active assignment' using errcode='23505'; end if;
    if coalesce((p_payload->>'is_primary')::boolean,false) then
      update private.manufacturer_territory_distributor_assignments set is_primary=false,updated_by=v_actor,updated_at=now()
      where territory_id=v_territory_id and assignment_status='active';
    end if;
    insert into private.manufacturer_territory_distributor_assignments(
      manufacturer_organization_id,territory_id,distributor_organization_id,assignment_status,is_primary,is_exclusive,
      authorised_brand_names,authorised_sku_ids,margin_percent,payment_terms,valid_from,valid_until,created_by,updated_by
    ) values (
      p_manufacturer_organization_id,v_territory_id,v_distributor_id,'active',
      coalesce((p_payload->>'is_primary')::boolean,false),coalesce((p_payload->>'is_exclusive')::boolean,false),
      coalesce(array(select jsonb_array_elements_text(coalesce(p_payload->'authorised_brand_names','[]'::jsonb))),'{}'),
      coalesce(array(select jsonb_array_elements_text(coalesce(p_payload->'authorised_sku_ids','[]'::jsonb))::uuid),'{}'),
      coalesce((p_payload->>'margin_percent')::numeric,0),nullif(btrim(p_payload->>'payment_terms'),''),
      coalesce(nullif(p_payload->>'valid_from','')::date,current_date),nullif(p_payload->>'valid_until','')::date,v_actor,v_actor
    ) returning id into v_assignment_id;
    select to_jsonb(a) into v_after from private.manufacturer_territory_distributor_assignments a where a.id=v_assignment_id;
    v_result:=jsonb_build_object('assignment_id',v_assignment_id,'status','assigned');

  elsif p_action='update_assignment' then
    v_assignment_id:=(p_payload->>'assignment_id')::uuid;
    select to_jsonb(a) into v_before from private.manufacturer_territory_distributor_assignments a
      where a.id=v_assignment_id and a.manufacturer_organization_id=p_manufacturer_organization_id for update;
    if v_before is null then raise exception 'Distributor assignment not found' using errcode='P0002'; end if;
    v_status:=coalesce(p_payload->>'assignment_status','active');
    if v_status not in ('active','suspended','terminated') then raise exception 'Invalid distributor assignment status' using errcode='22023'; end if;
    if v_status='active' and coalesce((p_payload->>'is_primary')::boolean,false) then
      update private.manufacturer_territory_distributor_assignments set is_primary=false,updated_by=v_actor,updated_at=now()
      where territory_id=(v_before->>'territory_id')::uuid and assignment_status='active' and id<>v_assignment_id;
    end if;
    update private.manufacturer_territory_distributor_assignments set
      assignment_status=v_status,
      is_primary=case when v_status='active' then coalesce((p_payload->>'is_primary')::boolean,is_primary) else false end,
      is_exclusive=coalesce((p_payload->>'is_exclusive')::boolean,is_exclusive),
      margin_percent=coalesce((p_payload->>'margin_percent')::numeric,margin_percent),
      payment_terms=case when p_payload ? 'payment_terms' then nullif(btrim(p_payload->>'payment_terms'),'') else payment_terms end,
      valid_from=coalesce(nullif(p_payload->>'valid_from','')::date,valid_from),
      valid_until=case when p_payload ? 'valid_until' then nullif(p_payload->>'valid_until','')::date else valid_until end,
      updated_by=v_actor,updated_at=now()
    where id=v_assignment_id and manufacturer_organization_id=p_manufacturer_organization_id;
    select to_jsonb(a) into v_after from private.manufacturer_territory_distributor_assignments a where a.id=v_assignment_id;
    v_result:=jsonb_build_object('assignment_id',v_assignment_id,'status',v_status);

  else
    raise exception 'Unsupported distribution configuration action: %',p_action using errcode='22023';
  end if;

  insert into private.company_admin_audit_events(actor_user_id,target_user_id,action,reason,before_state,after_state)
  values(v_actor,null,'company_admin.manufacturer_distribution.'||p_action,
    v_reason,v_before,v_after||jsonb_build_object('manufacturer_organization_id',p_manufacturer_organization_id,'result',v_result));
  return v_result;
end;
$function$;

revoke all on function public.get_lokli_admin_manufacturer_distribution_config(uuid) from public,anon;
grant execute on function public.get_lokli_admin_manufacturer_distribution_config(uuid) to authenticated;
revoke all on function public.manage_lokli_admin_manufacturer_distribution(uuid,text,jsonb) from public,anon;
grant execute on function public.manage_lokli_admin_manufacturer_distribution(uuid,text,jsonb) to authenticated;
) then
      raise exception 'Every PIN code must contain exactly six digits' using errcode='22023';
    end if;
    update private.manufacturer_territories set
      territory_name=coalesce(nullif(btrim(p_payload->>'territory_name'),''),territory_name),
      state=coalesce(nullif(btrim(p_payload->>'state'),''),state),
      district=case when p_payload ? 'district' then nullif(btrim(p_payload->>'district'),'') else district end,
      city=case when p_payload ? 'city' then nullif(btrim(p_payload->>'city'),'') else city end,
      tehsil_block=case when p_payload ? 'tehsil_block' then nullif(btrim(p_payload->>'tehsil_block'),'') else tehsil_block end,
      locality=case when p_payload ? 'locality' then nullif(btrim(p_payload->>'locality'),'') else locality end,
      postal_codes=case when p_payload ? 'postal_codes' then coalesce(array(select jsonb_array_elements_text(p_payload->'postal_codes')),'{}') else postal_codes end,
      coverage_status=coalesce(p_payload->>'coverage_status',coverage_status),
      is_active=coalesce(p_payload->>'coverage_status',coverage_status)='active',
      distribution_model=coalesce(p_payload->>'distribution_model',distribution_model),
      dispatch_responsibility=coalesce(p_payload->>'dispatch_responsibility',dispatch_responsibility),
      effective_start_date=coalesce(nullif(p_payload->>'effective_start_date','')::date,effective_start_date),
      effective_end_date=case when p_payload ? 'effective_end_date' then nullif(p_payload->>'effective_end_date','')::date else effective_end_date end,
      allow_direct_exception=coalesce((p_payload->>'allow_direct_exception')::boolean,allow_direct_exception),
      lead_time_days=coalesce((p_payload->>'lead_time_days')::int,lead_time_days),
      minimum_order_value_paise=coalesce((p_payload->>'minimum_order_value_paise')::bigint,minimum_order_value_paise),
      updated_at=now()
    where id=v_territory_id and manufacturer_organization_id=p_manufacturer_organization_id;
    select to_jsonb(t) into v_after from private.manufacturer_territories t where t.id=v_territory_id;
    v_result:=jsonb_build_object('territory_id',v_territory_id,'status','updated');

  elsif p_action='assign_distributor' then
    v_territory_id:=(p_payload->>'territory_id')::uuid;
    v_distributor_id:=(p_payload->>'distributor_organization_id')::uuid;
    perform 1 from private.manufacturer_territories t
      where t.id=v_territory_id and t.manufacturer_organization_id=p_manufacturer_organization_id
        and t.coverage_status='active' for update;
    if not found then raise exception 'Active territory not found for this manufacturer' using errcode='P0002'; end if;
    select distribution_model into v_model from private.manufacturer_territories where id=v_territory_id;
    if v_model not in ('distributor','hybrid','admin_controlled') then
      raise exception 'Change the territory distribution model to distributor, hybrid or admin-controlled before assigning a distributor' using errcode='22023';
    end if;
    if not exists(select 1 from public.organizations o where o.id=v_distributor_id and o.organization_type='supplier' and o.status='active')
       or exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=v_distributor_id) then
      raise exception 'Select an active, approved Supplier organisation; manufacturer-only accounts cannot be assigned as distributors' using errcode='22023';
    end if;
    if coalesce((p_payload->>'is_exclusive')::boolean,false) and exists(
      select 1 from private.manufacturer_territory_distributor_assignments a
      where a.territory_id=v_territory_id and a.assignment_status='active'
        and a.distributor_organization_id<>v_distributor_id
    ) then raise exception 'An exclusive distributor assignment cannot coexist with another active distributor' using errcode='23505'; end if;
    if exists(
      select 1 from private.manufacturer_territory_distributor_assignments a
      where a.territory_id=v_territory_id and a.assignment_status='active' and a.is_exclusive
        and a.distributor_organization_id<>v_distributor_id
    ) then raise exception 'An existing exclusive distributor assignment prevents another active assignment' using errcode='23505'; end if;
    if coalesce((p_payload->>'is_primary')::boolean,false) then
      update private.manufacturer_territory_distributor_assignments set is_primary=false,updated_by=v_actor,updated_at=now()
      where territory_id=v_territory_id and assignment_status='active';
    end if;
    insert into private.manufacturer_territory_distributor_assignments(
      manufacturer_organization_id,territory_id,distributor_organization_id,assignment_status,is_primary,is_exclusive,
      authorised_brand_names,authorised_sku_ids,margin_percent,payment_terms,valid_from,valid_until,created_by,updated_by
    ) values (
      p_manufacturer_organization_id,v_territory_id,v_distributor_id,'active',
      coalesce((p_payload->>'is_primary')::boolean,false),coalesce((p_payload->>'is_exclusive')::boolean,false),
      coalesce(array(select jsonb_array_elements_text(coalesce(p_payload->'authorised_brand_names','[]'::jsonb))),'{}'),
      coalesce(array(select jsonb_array_elements_text(coalesce(p_payload->'authorised_sku_ids','[]'::jsonb))::uuid),'{}'),
      coalesce((p_payload->>'margin_percent')::numeric,0),nullif(btrim(p_payload->>'payment_terms'),''),
      coalesce(nullif(p_payload->>'valid_from','')::date,current_date),nullif(p_payload->>'valid_until','')::date,v_actor,v_actor
    ) returning id into v_assignment_id;
    select to_jsonb(a) into v_after from private.manufacturer_territory_distributor_assignments a where a.id=v_assignment_id;
    v_result:=jsonb_build_object('assignment_id',v_assignment_id,'status','assigned');

  elsif p_action='update_assignment' then
    v_assignment_id:=(p_payload->>'assignment_id')::uuid;
    select to_jsonb(a) into v_before from private.manufacturer_territory_distributor_assignments a
      where a.id=v_assignment_id and a.manufacturer_organization_id=p_manufacturer_organization_id for update;
    if v_before is null then raise exception 'Distributor assignment not found' using errcode='P0002'; end if;
    v_status:=coalesce(p_payload->>'assignment_status','active');
    if v_status not in ('active','suspended','terminated') then raise exception 'Invalid distributor assignment status' using errcode='22023'; end if;
    if v_status='active' and coalesce((p_payload->>'is_primary')::boolean,false) then
      update private.manufacturer_territory_distributor_assignments set is_primary=false,updated_by=v_actor,updated_at=now()
      where territory_id=(v_before->>'territory_id')::uuid and assignment_status='active' and id<>v_assignment_id;
    end if;
    update private.manufacturer_territory_distributor_assignments set
      assignment_status=v_status,
      is_primary=case when v_status='active' then coalesce((p_payload->>'is_primary')::boolean,is_primary) else false end,
      is_exclusive=coalesce((p_payload->>'is_exclusive')::boolean,is_exclusive),
      margin_percent=coalesce((p_payload->>'margin_percent')::numeric,margin_percent),
      payment_terms=case when p_payload ? 'payment_terms' then nullif(btrim(p_payload->>'payment_terms'),'') else payment_terms end,
      valid_from=coalesce(nullif(p_payload->>'valid_from','')::date,valid_from),
      valid_until=case when p_payload ? 'valid_until' then nullif(p_payload->>'valid_until','')::date else valid_until end,
      updated_by=v_actor,updated_at=now()
    where id=v_assignment_id and manufacturer_organization_id=p_manufacturer_organization_id;
    select to_jsonb(a) into v_after from private.manufacturer_territory_distributor_assignments a where a.id=v_assignment_id;
    v_result:=jsonb_build_object('assignment_id',v_assignment_id,'status',v_status);

  else
    raise exception 'Unsupported distribution configuration action: %',p_action using errcode='22023';
  end if;

  insert into private.company_admin_audit_events(actor_user_id,target_user_id,action,reason,before_state,after_state)
  values(v_actor,null,'company_admin.manufacturer_distribution.'||p_action,
    v_reason,v_before,v_after||jsonb_build_object('manufacturer_organization_id',p_manufacturer_organization_id,'result',v_result));
  return v_result;
end;
$function$;

revoke all on function public.get_lokli_admin_manufacturer_distribution_config(uuid) from public,anon;
grant execute on function public.get_lokli_admin_manufacturer_distribution_config(uuid) to authenticated;
revoke all on function public.manage_lokli_admin_manufacturer_distribution(uuid,text,jsonb) from public,anon;
grant execute on function public.manage_lokli_admin_manufacturer_distribution(uuid,text,jsonb) to authenticated;
) then
      raise exception 'Every PIN code must contain exactly six digits' using errcode='22023';
    end if;
    update private.manufacturer_territories set
      territory_name=coalesce(nullif(btrim(p_payload->>'territory_name'),''),territory_name),
      state=coalesce(nullif(btrim(p_payload->>'state'),''),state),
      district=case when p_payload ? 'district' then nullif(btrim(p_payload->>'district'),'') else district end,
      city=case when p_payload ? 'city' then nullif(btrim(p_payload->>'city'),'') else city end,
      tehsil_block=case when p_payload ? 'tehsil_block' then nullif(btrim(p_payload->>'tehsil_block'),'') else tehsil_block end,
      locality=case when p_payload ? 'locality' then nullif(btrim(p_payload->>'locality'),'') else locality end,
      postal_codes=case when p_payload ? 'postal_codes' then coalesce(array(select jsonb_array_elements_text(p_payload->'postal_codes')),'{}') else postal_codes end,
      coverage_status=coalesce(p_payload->>'coverage_status',coverage_status),
      is_active=coalesce(p_payload->>'coverage_status',coverage_status)='active',
      distribution_model=coalesce(p_payload->>'distribution_model',distribution_model),
      dispatch_responsibility=coalesce(p_payload->>'dispatch_responsibility',dispatch_responsibility),
      effective_start_date=coalesce(nullif(p_payload->>'effective_start_date','')::date,effective_start_date),
      effective_end_date=case when p_payload ? 'effective_end_date' then nullif(p_payload->>'effective_end_date','')::date else effective_end_date end,
      allow_direct_exception=coalesce((p_payload->>'allow_direct_exception')::boolean,allow_direct_exception),
      lead_time_days=coalesce((p_payload->>'lead_time_days')::int,lead_time_days),
      minimum_order_value_paise=coalesce((p_payload->>'minimum_order_value_paise')::bigint,minimum_order_value_paise),
      updated_at=now()
    where id=v_territory_id and manufacturer_organization_id=p_manufacturer_organization_id;
    select to_jsonb(t) into v_after from private.manufacturer_territories t where t.id=v_territory_id;
    v_result:=jsonb_build_object('territory_id',v_territory_id,'status','updated');

  elsif p_action='assign_distributor' then
    v_territory_id:=(p_payload->>'territory_id')::uuid;
    v_distributor_id:=(p_payload->>'distributor_organization_id')::uuid;
    perform 1 from private.manufacturer_territories t
      where t.id=v_territory_id and t.manufacturer_organization_id=p_manufacturer_organization_id
        and t.coverage_status='active' for update;
    if not found then raise exception 'Active territory not found for this manufacturer' using errcode='P0002'; end if;
    select distribution_model into v_model from private.manufacturer_territories where id=v_territory_id;
    if v_model not in ('distributor','hybrid','admin_controlled') then
      raise exception 'Change the territory distribution model to distributor, hybrid or admin-controlled before assigning a distributor' using errcode='22023';
    end if;
    if not exists(select 1 from public.organizations o where o.id=v_distributor_id and o.organization_type='supplier' and o.status='active')
       or exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=v_distributor_id) then
      raise exception 'Select an active, approved Supplier organisation; manufacturer-only accounts cannot be assigned as distributors' using errcode='22023';
    end if;
    if coalesce((p_payload->>'is_exclusive')::boolean,false) and exists(
      select 1 from private.manufacturer_territory_distributor_assignments a
      where a.territory_id=v_territory_id and a.assignment_status='active'
        and a.distributor_organization_id<>v_distributor_id
    ) then raise exception 'An exclusive distributor assignment cannot coexist with another active distributor' using errcode='23505'; end if;
    if exists(
      select 1 from private.manufacturer_territory_distributor_assignments a
      where a.territory_id=v_territory_id and a.assignment_status='active' and a.is_exclusive
        and a.distributor_organization_id<>v_distributor_id
    ) then raise exception 'An existing exclusive distributor assignment prevents another active assignment' using errcode='23505'; end if;
    if coalesce((p_payload->>'is_primary')::boolean,false) then
      update private.manufacturer_territory_distributor_assignments set is_primary=false,updated_by=v_actor,updated_at=now()
      where territory_id=v_territory_id and assignment_status='active';
    end if;
    insert into private.manufacturer_territory_distributor_assignments(
      manufacturer_organization_id,territory_id,distributor_organization_id,assignment_status,is_primary,is_exclusive,
      authorised_brand_names,authorised_sku_ids,margin_percent,payment_terms,valid_from,valid_until,created_by,updated_by
    ) values (
      p_manufacturer_organization_id,v_territory_id,v_distributor_id,'active',
      coalesce((p_payload->>'is_primary')::boolean,false),coalesce((p_payload->>'is_exclusive')::boolean,false),
      coalesce(array(select jsonb_array_elements_text(coalesce(p_payload->'authorised_brand_names','[]'::jsonb))),'{}'),
      coalesce(array(select jsonb_array_elements_text(coalesce(p_payload->'authorised_sku_ids','[]'::jsonb))::uuid),'{}'),
      coalesce((p_payload->>'margin_percent')::numeric,0),nullif(btrim(p_payload->>'payment_terms'),''),
      coalesce(nullif(p_payload->>'valid_from','')::date,current_date),nullif(p_payload->>'valid_until','')::date,v_actor,v_actor
    ) returning id into v_assignment_id;
    select to_jsonb(a) into v_after from private.manufacturer_territory_distributor_assignments a where a.id=v_assignment_id;
    v_result:=jsonb_build_object('assignment_id',v_assignment_id,'status','assigned');

  elsif p_action='update_assignment' then
    v_assignment_id:=(p_payload->>'assignment_id')::uuid;
    select to_jsonb(a) into v_before from private.manufacturer_territory_distributor_assignments a
      where a.id=v_assignment_id and a.manufacturer_organization_id=p_manufacturer_organization_id for update;
    if v_before is null then raise exception 'Distributor assignment not found' using errcode='P0002'; end if;
    v_status:=coalesce(p_payload->>'assignment_status','active');
    if v_status not in ('active','suspended','terminated') then raise exception 'Invalid distributor assignment status' using errcode='22023'; end if;
    if v_status='active' and coalesce((p_payload->>'is_primary')::boolean,false) then
      update private.manufacturer_territory_distributor_assignments set is_primary=false,updated_by=v_actor,updated_at=now()
      where territory_id=(v_before->>'territory_id')::uuid and assignment_status='active' and id<>v_assignment_id;
    end if;
    update private.manufacturer_territory_distributor_assignments set
      assignment_status=v_status,
      is_primary=case when v_status='active' then coalesce((p_payload->>'is_primary')::boolean,is_primary) else false end,
      is_exclusive=coalesce((p_payload->>'is_exclusive')::boolean,is_exclusive),
      margin_percent=coalesce((p_payload->>'margin_percent')::numeric,margin_percent),
      payment_terms=case when p_payload ? 'payment_terms' then nullif(btrim(p_payload->>'payment_terms'),'') else payment_terms end,
      valid_from=coalesce(nullif(p_payload->>'valid_from','')::date,valid_from),
      valid_until=case when p_payload ? 'valid_until' then nullif(p_payload->>'valid_until','')::date else valid_until end,
      updated_by=v_actor,updated_at=now()
    where id=v_assignment_id and manufacturer_organization_id=p_manufacturer_organization_id;
    select to_jsonb(a) into v_after from private.manufacturer_territory_distributor_assignments a where a.id=v_assignment_id;
    v_result:=jsonb_build_object('assignment_id',v_assignment_id,'status',v_status);

  else
    raise exception 'Unsupported distribution configuration action: %',p_action using errcode='22023';
  end if;

  insert into private.company_admin_audit_events(actor_user_id,target_user_id,action,reason,before_state,after_state)
  values(v_actor,null,'company_admin.manufacturer_distribution.'||p_action,
    v_reason,v_before,v_after||jsonb_build_object('manufacturer_organization_id',p_manufacturer_organization_id,'result',v_result));
  return v_result;
end;
$function$;

revoke all on function public.get_lokli_admin_manufacturer_distribution_config(uuid) from public,anon;
grant execute on function public.get_lokli_admin_manufacturer_distribution_config(uuid) to authenticated;
revoke all on function public.manage_lokli_admin_manufacturer_distribution(uuid,text,jsonb) from public,anon;
grant execute on function public.manage_lokli_admin_manufacturer_distribution(uuid,text,jsonb) to authenticated;
