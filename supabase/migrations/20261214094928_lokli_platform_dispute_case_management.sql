-- Lokli platform-wide dispute and support case management.
-- Existing supplier invoice disputes remain the financial source of truth and are
-- mirrored into this queue for company visibility; Company Admin cannot bypass
-- the retailer/supplier financial resolution workflow.

create table if not exists private.platform_disputes (
  id uuid primary key default gen_random_uuid(),
  case_number text not null unique default (
    'LKD-' || to_char(now() at time zone 'UTC', 'YYMMDD') || '-' ||
    upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))
  ),
  claimant_user_id uuid not null references auth.users(id) on delete restrict,
  claimant_role text not null check (claimant_role in ('customer','retailer','supplier')),
  claimant_organization_id uuid references public.organizations(id) on delete restrict,
  respondent_user_id uuid references auth.users(id) on delete restrict,
  respondent_organization_id uuid references public.organizations(id) on delete restrict,
  category text not null check (category in (
    'order','payment','delivery','product','account','supplier_invoice','store_service','other'
  )),
  subject text not null check (char_length(btrim(subject)) between 5 and 160),
  description text not null check (char_length(btrim(description)) between 10 and 5000),
  reference_type text check (reference_type in ('store_order','purchase_order','supplier_invoice')),
  reference_id uuid,
  source_dispute_id uuid unique references public.supplier_invoice_disputes(id) on delete restrict,
  status text not null default 'open' check (status in (
    'open','under_review','awaiting_response','resolved','closed'
  )),
  priority text not null default 'normal' check (priority in ('low','normal','high','urgent')),
  assigned_admin_user_id uuid references auth.users(id) on delete set null,
  resolution_note text,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint platform_disputes_reference_pair check (
    (reference_type is null and reference_id is null)
    or (reference_type is not null and reference_id is not null)
  ),
  constraint platform_disputes_distinct_parties check (
    claimant_user_id is distinct from respondent_user_id
    and (
      claimant_organization_id is null
      or respondent_organization_id is null
      or claimant_organization_id <> respondent_organization_id
    )
  )
);

create index if not exists platform_disputes_claimant_user_idx
  on private.platform_disputes(claimant_user_id, updated_at desc);
create index if not exists platform_disputes_claimant_org_idx
  on private.platform_disputes(claimant_organization_id, updated_at desc)
  where claimant_organization_id is not null;
create index if not exists platform_disputes_respondent_org_idx
  on private.platform_disputes(respondent_organization_id, updated_at desc)
  where respondent_organization_id is not null;
create index if not exists platform_disputes_status_idx
  on private.platform_disputes(status, priority, updated_at desc);
create index if not exists platform_disputes_assignee_idx
  on private.platform_disputes(assigned_admin_user_id, status, updated_at desc);

create table if not exists private.platform_dispute_messages (
  id uuid primary key default gen_random_uuid(),
  dispute_id uuid not null references private.platform_disputes(id) on delete restrict,
  author_user_id uuid references auth.users(id) on delete set null,
  author_role text not null check (author_role in ('customer','retailer','supplier','company_admin','system')),
  visibility text not null default 'participants' check (visibility in ('participants','internal')),
  body text not null check (char_length(btrim(body)) between 2 and 5000),
  created_at timestamptz not null default now()
);
create index if not exists platform_dispute_messages_case_idx
  on private.platform_dispute_messages(dispute_id, created_at);

create table if not exists private.platform_dispute_events (
  id uuid primary key default gen_random_uuid(),
  dispute_id uuid not null references private.platform_disputes(id) on delete restrict,
  actor_user_id uuid references auth.users(id) on delete set null,
  event_type text not null check (char_length(btrim(event_type)) between 2 and 100),
  before_state jsonb,
  after_state jsonb,
  created_at timestamptz not null default now()
);
create index if not exists platform_dispute_events_case_idx
  on private.platform_dispute_events(dispute_id, created_at desc);

alter table private.platform_disputes enable row level security;
alter table private.platform_dispute_messages enable row level security;
alter table private.platform_dispute_events enable row level security;
revoke all on table private.platform_disputes, private.platform_dispute_messages,
  private.platform_dispute_events from public, anon, authenticated, service_role;

create or replace function private.has_platform_dispute_permission(
  p_actor_user_id uuid,
  p_permission text
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from private.company_admin_grants g
    where g.user_id = p_actor_user_id
      and g.grant_status = 'active'
      and g.revoked_at is null
      and (g.staff_role = 'super_admin' or g.permissions @> array[p_permission]::text[])
  );
$function$;
revoke all on function private.has_platform_dispute_permission(uuid,text) from public, anon, authenticated, service_role;

create or replace function private.can_access_platform_dispute(
  p_dispute_id uuid,
  p_actor_user_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select p_actor_user_id is not null and exists (
    select 1
    from private.platform_disputes d
    where d.id = p_dispute_id
      and (
        d.claimant_user_id = p_actor_user_id
        or d.respondent_user_id = p_actor_user_id
        or exists (
          select 1 from public.organization_memberships m
          where m.organization_id = d.claimant_organization_id
            and m.user_id = p_actor_user_id and m.status = 'active'
        )
        or exists (
          select 1 from public.organization_memberships m
          where m.organization_id = d.respondent_organization_id
            and m.user_id = p_actor_user_id and m.status = 'active'
        )
      )
  );
$function$;
revoke all on function private.can_access_platform_dispute(uuid,uuid) from public, anon, authenticated, service_role;

create or replace function public.create_lokli_platform_dispute(
  p_category text,
  p_subject text,
  p_description text,
  p_claimant_organization_id uuid default null,
  p_reference_type text default null,
  p_reference_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_claimant_role text;
  v_claimant_org uuid := p_claimant_organization_id;
  v_respondent_org uuid;
  v_respondent_user uuid;
  v_customer_id uuid;
  v_order_org uuid;
  v_buyer_org uuid;
  v_supplier_org uuid;
  v_case_id uuid;
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_category is null or p_category not in (
    'order','payment','delivery','product','account','supplier_invoice','store_service','other'
  ) then
    raise exception 'Choose a valid support category' using errcode = '22023';
  end if;
  if p_subject is null or char_length(btrim(p_subject)) not between 5 and 160
    or p_description is null or char_length(btrim(p_description)) not between 10 and 5000
  then
    raise exception 'Add a subject and a clear description' using errcode = '22023';
  end if;
  if (p_reference_type is null) <> (p_reference_id is null) then
    raise exception 'A reference type and reference ID must be supplied together' using errcode = '22023';
  end if;

  if p_reference_type = 'store_order' then
    select so.customer_id, so.organization_id
      into v_customer_id, v_order_org
    from public.store_orders so where so.id = p_reference_id;
    if not found then raise exception 'Store order not found' using errcode = 'P0002'; end if;

    if v_customer_id = v_actor then
      v_claimant_role := 'customer';
      if v_claimant_org is not null then
        raise exception 'Customer order cases cannot be filed under an organization' using errcode = '22023';
      end if;
      v_respondent_org := v_order_org;
    elsif exists (
      select 1 from public.organizations o
      join public.organization_memberships m on m.organization_id = o.id
      where o.id = v_order_org and o.organization_type = 'retailer'
        and o.status = 'active' and m.user_id = v_actor and m.status = 'active'
    ) then
      v_claimant_role := 'retailer';
      if v_claimant_org is not null and v_claimant_org <> v_order_org then
        raise exception 'The selected organization does not own this order' using errcode = '42501';
      end if;
      v_claimant_org := v_order_org;
      v_respondent_user := v_customer_id;
    else
      raise exception 'You are not a participant in this store order' using errcode = '42501';
    end if;

  elsif p_reference_type in ('purchase_order','supplier_invoice') then
    if p_reference_type = 'purchase_order' then
      select po.buyer_organization_id, po.supplier_organization_id
        into v_buyer_org, v_supplier_org
      from public.purchase_orders po where po.id = p_reference_id;
    else
      select po.buyer_organization_id, po.supplier_organization_id
        into v_buyer_org, v_supplier_org
      from public.purchase_supplier_invoices i
      join public.purchase_orders po on po.id = i.purchase_order_id
      where i.id = p_reference_id;
    end if;
    if v_buyer_org is null or v_supplier_org is null then
      raise exception 'Purchase reference not found' using errcode = 'P0002';
    end if;

    if v_claimant_org is not null then
      if v_claimant_org = v_buyer_org and exists (
        select 1 from public.organization_memberships m
        where m.organization_id = v_buyer_org and m.user_id = v_actor and m.status = 'active'
      ) then
        v_claimant_role := 'retailer';
        v_respondent_org := v_supplier_org;
      elsif v_claimant_org = v_supplier_org and exists (
        select 1 from public.organization_memberships m
        where m.organization_id = v_supplier_org and m.user_id = v_actor and m.status = 'active'
      ) then
        v_claimant_role := 'supplier';
        v_respondent_org := v_buyer_org;
      else
        raise exception 'You are not an active member of the selected purchase organization' using errcode = '42501';
      end if;
    elsif exists (
      select 1 from public.organization_memberships m
      where m.organization_id = v_buyer_org and m.user_id = v_actor and m.status = 'active'
    ) then
      v_claimant_role := 'retailer';
      v_claimant_org := v_buyer_org;
      v_respondent_org := v_supplier_org;
    elsif exists (
      select 1 from public.organization_memberships m
      where m.organization_id = v_supplier_org and m.user_id = v_actor and m.status = 'active'
    ) then
      v_claimant_role := 'supplier';
      v_claimant_org := v_supplier_org;
      v_respondent_org := v_buyer_org;
    else
      raise exception 'You are not a participant in this purchase record' using errcode = '42501';
    end if;

  elsif p_reference_type is not null then
    raise exception 'Unsupported support reference type' using errcode = '22023';
  elsif v_claimant_org is not null then
    select o.organization_type into v_claimant_role
    from public.organizations o
    join public.organization_memberships m on m.organization_id = o.id
    where o.id = v_claimant_org and o.status = 'active'
      and m.user_id = v_actor and m.status = 'active';
    if coalesce(v_claimant_role,'') not in ('retailer','supplier') then
      raise exception 'An active retailer or supplier organization membership is required' using errcode = '42501';
    end if;
  else
    select p.role::text into v_claimant_role
    from public.profiles p
    where p.id = v_actor and p.account_status = 'active';
    if v_claimant_role <> 'customer' then
      raise exception 'Choose an active retailer or supplier organization to file this case' using errcode = '42501';
    end if;
  end if;

  insert into private.platform_disputes (
    claimant_user_id, claimant_role, claimant_organization_id,
    respondent_user_id, respondent_organization_id,
    category, subject, description, reference_type, reference_id
  ) values (
    v_actor, v_claimant_role, v_claimant_org,
    v_respondent_user, v_respondent_org,
    p_category, btrim(p_subject), btrim(p_description), p_reference_type, p_reference_id
  ) returning id into v_case_id;

  insert into private.platform_dispute_messages (
    dispute_id, author_user_id, author_role, visibility, body
  ) values (v_case_id, v_actor, v_claimant_role, 'participants', btrim(p_description));

  insert into private.platform_dispute_events (
    dispute_id, actor_user_id, event_type, after_state
  ) values (
    v_case_id, v_actor, 'case.created',
    jsonb_build_object('status','open','category',p_category,'claimant_role',v_claimant_role)
  );

  return v_case_id;
end;
$function$;

create or replace function public.list_my_lokli_platform_disputes()
returns table (
  id uuid,
  case_number text,
  claimant_role text,
  category text,
  subject text,
  status text,
  priority text,
  claimant_organization_name text,
  respondent_organization_name text,
  reference_type text,
  reference_id uuid,
  created_at timestamptz,
  updated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare v_actor uuid := (select auth.uid());
begin
  if v_actor is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  return query
    select d.id, d.case_number, d.claimant_role, d.category, d.subject,
      d.status, d.priority, co.name, ro.name, d.reference_type, d.reference_id,
      d.created_at, d.updated_at
    from private.platform_disputes d
    left join public.organizations co on co.id = d.claimant_organization_id
    left join public.organizations ro on ro.id = d.respondent_organization_id
    where private.can_access_platform_dispute(d.id, v_actor)
    order by d.updated_at desc
    limit 100;
end;
$function$;

create or replace function public.list_lokli_platform_disputes(
  p_status text default null,
  p_limit integer default 100
)
returns table (
  id uuid,
  case_number text,
  claimant_user_id uuid,
  claimant_role text,
  claimant_organization_id uuid,
  claimant_organization_name text,
  respondent_user_id uuid,
  respondent_organization_id uuid,
  respondent_organization_name text,
  category text,
  subject text,
  description text,
  reference_type text,
  reference_id uuid,
  source_dispute_id uuid,
  status text,
  priority text,
  assigned_admin_user_id uuid,
  resolution_note text,
  created_at timestamptz,
  updated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare v_actor uuid := (select auth.uid());
begin
  if v_actor is null or not private.has_platform_dispute_permission(v_actor, 'support.disputes.read')
    and not private.has_platform_dispute_permission(v_actor, 'support.disputes.manage')
  then
    raise exception 'Company dispute read permission required' using errcode = '42501';
  end if;
  if p_status is not null and p_status not in ('open','under_review','awaiting_response','resolved','closed') then
    raise exception 'Invalid dispute status filter' using errcode = '22023';
  end if;
  return query
    select d.id, d.case_number, d.claimant_user_id, d.claimant_role,
      d.claimant_organization_id, co.name, d.respondent_user_id,
      d.respondent_organization_id, ro.name, d.category, d.subject,
      d.description, d.reference_type, d.reference_id, d.source_dispute_id,
      d.status, d.priority, d.assigned_admin_user_id, d.resolution_note,
      d.created_at, d.updated_at
    from private.platform_disputes d
    left join public.organizations co on co.id = d.claimant_organization_id
    left join public.organizations ro on ro.id = d.respondent_organization_id
    where p_status is null or d.status = p_status
    order by
      case d.priority when 'urgent' then 1 when 'high' then 2 when 'normal' then 3 else 4 end,
      d.updated_at desc
    limit least(greatest(coalesce(p_limit,100),1),200);
end;
$function$;

create or replace function public.get_lokli_platform_dispute_messages(p_dispute_id uuid)
returns table (
  id uuid,
  author_user_id uuid,
  author_role text,
  visibility text,
  body text,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_is_admin boolean;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  v_is_admin := private.has_platform_dispute_permission(v_actor, 'support.disputes.read')
    or private.has_platform_dispute_permission(v_actor, 'support.disputes.manage');
  if not private.can_access_platform_dispute(p_dispute_id, v_actor) and not v_is_admin then
    raise exception 'Dispute access denied' using errcode = '42501';
  end if;
  return query
    select m.id, m.author_user_id, m.author_role, m.visibility, m.body, m.created_at
    from private.platform_dispute_messages m
    where m.dispute_id = p_dispute_id
      and (m.visibility = 'participants' or v_is_admin)
    order by m.created_at;
end;
$function$;

create or replace function public.reply_lokli_platform_dispute(
  p_dispute_id uuid,
  p_message text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_case private.platform_disputes%rowtype;
  v_role text := 'participant';
  v_message_id uuid;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  if p_message is null or char_length(btrim(p_message)) not between 2 and 5000 then
    raise exception 'Message must contain 2 to 5000 characters' using errcode = '22023';
  end if;
  select * into v_case from private.platform_disputes d where d.id = p_dispute_id for update;
  if not found or not private.can_access_platform_dispute(p_dispute_id, v_actor) then
    raise exception 'Dispute access denied' using errcode = '42501';
  end if;
  if v_case.claimant_user_id = v_actor then v_role := v_case.claimant_role;
  elsif v_case.respondent_user_id = v_actor then v_role := 'participant';
  elsif exists (select 1 from public.organization_memberships m where m.organization_id = v_case.claimant_organization_id and m.user_id = v_actor and m.status = 'active') then
    select o.organization_type into v_role from public.organizations o where o.id = v_case.claimant_organization_id;
  elsif exists (select 1 from public.organization_memberships m where m.organization_id = v_case.respondent_organization_id and m.user_id = v_actor and m.status = 'active') then
    select o.organization_type into v_role from public.organizations o where o.id = v_case.respondent_organization_id;
  end if;

  insert into private.platform_dispute_messages(dispute_id,author_user_id,author_role,visibility,body)
  values (p_dispute_id,v_actor,v_role,'participants',btrim(p_message))
  returning id into v_message_id;

  if v_case.status in ('resolved','closed') and v_case.source_dispute_id is null then
    update private.platform_disputes
    set status='open', resolution_note=null, resolved_at=null, updated_at=now()
    where id=p_dispute_id;
    insert into private.platform_dispute_events(dispute_id,actor_user_id,event_type,before_state,after_state)
    values(p_dispute_id,v_actor,'case.reopened',jsonb_build_object('status',v_case.status),jsonb_build_object('status','open'));
  else
    update private.platform_disputes set updated_at=now() where id=p_dispute_id;
    insert into private.platform_dispute_events(dispute_id,actor_user_id,event_type,after_state)
    values(p_dispute_id,v_actor,'message.added',jsonb_build_object('visibility','participants'));
  end if;
  return v_message_id;
end;
$function$;

create or replace function public.admin_update_lokli_platform_dispute(
  p_dispute_id uuid,
  p_status text,
  p_priority text,
  p_assigned_admin_user_id uuid default null,
  p_resolution_note text default null,
  p_internal_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_case private.platform_disputes%rowtype;
  v_after jsonb;
begin
  if v_actor is null or not private.has_platform_dispute_permission(v_actor,'support.disputes.manage') then
    raise exception 'Company dispute management permission required' using errcode = '42501';
  end if;
  if p_status is null or p_status not in ('open','under_review','awaiting_response','resolved','closed')
    or p_priority is null or p_priority not in ('low','normal','high','urgent')
  then
    raise exception 'Invalid dispute status or priority' using errcode = '22023';
  end if;
  if p_status in ('resolved','closed') and char_length(btrim(coalesce(p_resolution_note,''))) < 5 then
    raise exception 'A resolution note of at least 5 characters is required' using errcode = '22023';
  end if;
  if p_assigned_admin_user_id is not null and not exists (
    select 1 from private.company_admin_grants g
    where g.user_id=p_assigned_admin_user_id and g.grant_status='active' and g.revoked_at is null
  ) then
    raise exception 'Assignee must be an active Company Admin staff identity' using errcode = '22023';
  end if;

  select * into v_case from private.platform_disputes d where d.id=p_dispute_id for update;
  if not found then raise exception 'Dispute not found' using errcode = 'P0002'; end if;

  if v_case.source_dispute_id is not null and p_status in ('resolved','closed') then
    if not exists (
      select 1 from public.supplier_invoice_disputes sd
      where sd.id=v_case.source_dispute_id and sd.status='resolved_payable'
    ) then
      raise exception 'Supplier invoice financial disputes must be resolved through the existing retailer/supplier workflow' using errcode = '42501';
    end if;
  end if;

  update private.platform_disputes d
  set status=p_status,
      priority=p_priority,
      assigned_admin_user_id=p_assigned_admin_user_id,
      resolution_note=case when p_status in ('resolved','closed') then left(btrim(p_resolution_note),2000) else null end,
      resolved_at=case when p_status in ('resolved','closed') then now() else null end,
      updated_at=now()
  where d.id=p_dispute_id
  returning to_jsonb(d) into v_after;

  insert into private.platform_dispute_events(dispute_id,actor_user_id,event_type,before_state,after_state)
  values(p_dispute_id,v_actor,'case.admin_updated',to_jsonb(v_case),v_after);

  insert into private.company_admin_audit_events(
    actor_user_id,target_user_id,action,reason,before_state,after_state
  ) values (
    v_actor,v_case.claimant_user_id,'company_admin.dispute.update',
    case when nullif(btrim(p_resolution_note),'') is null
      then 'Platform dispute case updated'
      else 'Case update: ' || left(btrim(p_resolution_note),970) end,
    to_jsonb(v_case),v_after
  );

  if p_internal_note is not null and char_length(btrim(p_internal_note))>0 then
    if char_length(btrim(p_internal_note))>5000 then
      raise exception 'Internal note is too long' using errcode = '22023';
    end if;
    insert into private.platform_dispute_messages(dispute_id,author_user_id,author_role,visibility,body)
    values(p_dispute_id,v_actor,'company_admin','internal',btrim(p_internal_note));
  end if;

  return jsonb_build_object('id',p_dispute_id,'status',p_status,'priority',p_priority);
end;
$function$;

create or replace function public.admin_add_lokli_platform_dispute_message(
  p_dispute_id uuid,
  p_message text,
  p_visibility text default 'participants'
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := (select auth.uid());
  v_message_id uuid;
begin
  if v_actor is null or not private.has_platform_dispute_permission(v_actor,'support.disputes.manage') then
    raise exception 'Company dispute management permission required' using errcode = '42501';
  end if;
  if p_visibility not in ('participants','internal') then
    raise exception 'Message visibility must be participants or internal' using errcode = '22023';
  end if;
  if p_message is null or char_length(btrim(p_message)) not between 2 and 5000 then
    raise exception 'Message must contain 2 to 5000 characters' using errcode = '22023';
  end if;
  if not exists(select 1 from private.platform_disputes d where d.id=p_dispute_id) then
    raise exception 'Dispute not found' using errcode = 'P0002';
  end if;
  insert into private.platform_dispute_messages(dispute_id,author_user_id,author_role,visibility,body)
  values(p_dispute_id,v_actor,'company_admin',p_visibility,btrim(p_message))
  returning id into v_message_id;
  update private.platform_disputes set updated_at=now() where id=p_dispute_id;
  insert into private.platform_dispute_events(dispute_id,actor_user_id,event_type,after_state)
  values(p_dispute_id,v_actor,'case.admin_message_added',jsonb_build_object('visibility',p_visibility));
  insert into private.company_admin_audit_events(actor_user_id,target_user_id,action,reason,after_state)
  select v_actor,d.claimant_user_id,'company_admin.dispute.message','Company Admin message: '||left(btrim(p_message),970),
    jsonb_build_object('dispute_id',p_dispute_id,'visibility',p_visibility)
  from private.platform_disputes d where d.id=p_dispute_id;
  return v_message_id;
end;
$function$;

revoke all on function public.create_lokli_platform_dispute(text,text,text,uuid,text,uuid) from public,anon;
revoke all on function public.list_my_lokli_platform_disputes() from public,anon;
revoke all on function public.list_lokli_platform_disputes(text,integer) from public,anon;
revoke all on function public.get_lokli_platform_dispute_messages(uuid) from public,anon;
revoke all on function public.reply_lokli_platform_dispute(uuid,text) from public,anon;
revoke all on function public.admin_update_lokli_platform_dispute(uuid,text,text,uuid,text,text) from public,anon;
revoke all on function public.admin_add_lokli_platform_dispute_message(uuid,text,text) from public,anon;
grant execute on function public.create_lokli_platform_dispute(text,text,text,uuid,text,uuid) to authenticated;
grant execute on function public.list_my_lokli_platform_disputes() to authenticated;
grant execute on function public.list_lokli_platform_disputes(text,integer) to authenticated;
grant execute on function public.get_lokli_platform_dispute_messages(uuid) to authenticated;
grant execute on function public.reply_lokli_platform_dispute(uuid,text) to authenticated;
grant execute on function public.admin_update_lokli_platform_dispute(uuid,text,text,uuid,text,text) to authenticated;
grant execute on function public.admin_add_lokli_platform_dispute_message(uuid,text,text) to authenticated;

create or replace function private.mirror_supplier_invoice_dispute_to_platform_case()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_case_id uuid;
  v_invoice_number text;
  v_status text;
begin
  if tg_op='INSERT' then
    select i.invoice_number into v_invoice_number
    from public.purchase_supplier_invoices i where i.id=new.invoice_id;

    insert into private.platform_disputes(
      claimant_user_id,claimant_role,claimant_organization_id,
      respondent_organization_id,category,subject,description,
      reference_type,reference_id,source_dispute_id,status,created_at,updated_at
    ) values (
      new.raised_by,'retailer',new.buyer_organization_id,
      new.supplier_organization_id,'supplier_invoice',
      'Supplier invoice dispute · '||coalesce(v_invoice_number,'invoice'),
      new.reason,'supplier_invoice',new.invoice_id,new.id,'open',new.created_at,new.updated_at
    ) returning id into v_case_id;

    insert into private.platform_dispute_messages(dispute_id,author_user_id,author_role,visibility,body,created_at)
    values(v_case_id,new.raised_by,'retailer','participants',new.reason,new.created_at);
    insert into private.platform_dispute_events(dispute_id,actor_user_id,event_type,after_state,created_at)
    values(v_case_id,new.raised_by,'case.mirrored_supplier_invoice_dispute',
      jsonb_build_object('source_dispute_id',new.id,'status',new.status),new.created_at);
    return new;
  end if;

  select d.id into v_case_id from private.platform_disputes d where d.source_dispute_id=new.id;
  if v_case_id is null then return new; end if;

  if new.supplier_response is distinct from old.supplier_response and nullif(btrim(coalesce(new.supplier_response,'')),'') is not null then
    insert into private.platform_dispute_messages(dispute_id,author_user_id,author_role,visibility,body,created_at)
    values(v_case_id,new.responded_by,'supplier','participants',new.supplier_response,coalesce(new.responded_at,now()));
  end if;
  if new.resolution_note is distinct from old.resolution_note and nullif(btrim(coalesce(new.resolution_note,'')),'') is not null then
    insert into private.platform_dispute_messages(dispute_id,author_user_id,author_role,visibility,body,created_at)
    values(v_case_id,new.resolved_by,'retailer','participants',new.resolution_note,coalesce(new.resolved_at,now()));
  end if;

  v_status := case new.status
    when 'supplier_responded' then 'under_review'
    when 'credit_note_pending' then 'awaiting_response'
    when 'resolved_payable' then 'resolved'
    else 'open'
  end;

  update private.platform_disputes
  set status=v_status,
      resolution_note=case when new.status='resolved_payable' then new.resolution_note else null end,
      resolved_at=case when new.status='resolved_payable' then new.resolved_at else null end,
      updated_at=new.updated_at
  where id=v_case_id;

  insert into private.platform_dispute_events(dispute_id,actor_user_id,event_type,after_state)
  values(v_case_id,coalesce(new.responded_by,new.resolved_by,new.raised_by),'case.supplier_invoice_dispute_synced',
    jsonb_build_object('source_status',new.status,'case_status',v_status));
  return new;
end;
$function$;
revoke all on function private.mirror_supplier_invoice_dispute_to_platform_case() from public,anon,authenticated,service_role;

drop trigger if exists supplier_invoice_dispute_platform_case_mirror on public.supplier_invoice_disputes;
create trigger supplier_invoice_dispute_platform_case_mirror
after insert or update of status,supplier_response,resolution_note on public.supplier_invoice_disputes
for each row execute function private.mirror_supplier_invoice_dispute_to_platform_case();

-- Mirror existing supplier invoice disputes so Company Admin has one queue.
insert into private.platform_disputes(
  claimant_user_id,claimant_role,claimant_organization_id,
  respondent_organization_id,category,subject,description,
  reference_type,reference_id,source_dispute_id,status,resolution_note,
  resolved_at,created_at,updated_at
)
select
  d.raised_by,'retailer',d.buyer_organization_id,d.supplier_organization_id,
  'supplier_invoice','Supplier invoice dispute · '||coalesce(i.invoice_number,'invoice'),
  d.reason,'supplier_invoice',d.invoice_id,d.id,
  case d.status when 'supplier_responded' then 'under_review'
    when 'credit_note_pending' then 'awaiting_response'
    when 'resolved_payable' then 'resolved' else 'open' end,
  case when d.status='resolved_payable' then d.resolution_note else null end,
  case when d.status='resolved_payable' then d.resolved_at else null end,
  d.created_at,d.updated_at
from public.supplier_invoice_disputes d
join public.purchase_supplier_invoices i on i.id=d.invoice_id
where not exists (
  select 1 from private.platform_disputes p where p.source_dispute_id=d.id
);

insert into private.platform_dispute_messages(dispute_id,author_user_id,author_role,visibility,body,created_at)
select p.id,d.raised_by,'retailer','participants',d.reason,d.created_at
from private.platform_disputes p
join public.supplier_invoice_disputes d on d.id=p.source_dispute_id
where not exists(select 1 from private.platform_dispute_messages m where m.dispute_id=p.id);

insert into private.platform_dispute_messages(dispute_id,author_user_id,author_role,visibility,body,created_at)
select p.id,d.responded_by,'supplier','participants',d.supplier_response,coalesce(d.responded_at,now())
from private.platform_disputes p
join public.supplier_invoice_disputes d on d.id=p.source_dispute_id
where nullif(btrim(coalesce(d.supplier_response,'')),'') is not null
  and not exists (
    select 1 from private.platform_dispute_messages m
    where m.dispute_id=p.id and m.body=d.supplier_response
  );

insert into private.platform_dispute_events(dispute_id,actor_user_id,event_type,after_state,created_at)
select p.id,d.raised_by,'case.mirrored_supplier_invoice_dispute',
  jsonb_build_object('source_dispute_id',d.id,'source_status',d.status),d.created_at
from private.platform_disputes p
join public.supplier_invoice_disputes d on d.id=p.source_dispute_id
where not exists(select 1 from private.platform_dispute_events e where e.dispute_id=p.id);

comment on table private.platform_disputes is
  'Private platform-wide support/dispute case registry. Participant access is through ownership-checked RPCs; supplier invoice cases mirror the existing financial dispute workflow.';
comment on table private.platform_dispute_messages is
  'Append-only participant conversation and company-internal notes for platform dispute cases.';
comment on table private.platform_dispute_events is
  'Append-only event history for platform dispute lifecycle changes.';
