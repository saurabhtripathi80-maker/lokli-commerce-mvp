-- Store-scoped invitations and team management.
-- Store access is independent from organisation-wide roles; an invitee receives
-- only the selected store membership. A minimal organisation membership is
-- created at acceptance because store_memberships references it.
create table if not exists public.store_invitations (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null,
  organization_id uuid not null,
  email text not null,
  role text not null check (role in ('owner','admin','manager','cashier','stock_manager','viewer')),
  status text not null default 'pending' check (status in ('pending','accepted','revoked','expired')),
  invited_by uuid references auth.users(id) on delete set null,
  accepted_by uuid references auth.users(id) on delete set null,
  expires_at timestamptz not null default (now() + interval '7 days'),
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint store_invitations_store_org_fkey
    foreign key (store_id, organization_id)
    references public.stores(id, organization_id) on delete cascade
);

create unique index if not exists store_invitations_one_pending_email
  on public.store_invitations(store_id, email) where status='pending';
create index if not exists store_invitations_org_store_status
  on public.store_invitations(organization_id, store_id, status, created_at desc);

alter table public.store_invitations enable row level security;
revoke all on table public.store_invitations from anon, authenticated;

create or replace function public.create_lokli_store_email_invitation(
  p_store_id uuid, p_email text, p_role text default 'cashier'
)
returns uuid
language plpgsql security definer set search_path=''
as $function$
declare
  v_actor uuid:=auth.uid();
  v_org_id uuid;
  v_actor_store_role text;
  v_actor_org_role text;
  v_email text:=lower(btrim(coalesce(p_email,'')));
  v_id uuid;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
  if v_email !~ '^[a-z0-9._%+-]+@[a-z0-9.-]+[.][a-z]{2,}$' then
    raise exception 'Enter a valid email address' using errcode='22023';
  end if;
  if p_role is null or p_role not in ('owner','admin','manager','cashier','stock_manager','viewer') then
    raise exception 'Invalid store role' using errcode='22023';
  end if;

  select s.organization_id into v_org_id
  from public.stores s where s.id=p_store_id for update;
  if v_org_id is null then raise exception 'Store not found' using errcode='P0002'; end if;

  select sm.role,om.role into v_actor_store_role,v_actor_org_role
  from public.store_memberships sm
  join public.organization_memberships om
    on om.organization_id=sm.organization_id and om.user_id=sm.user_id
  where sm.store_id=p_store_id and sm.user_id=v_actor
    and sm.status='active' and om.status='active'
  for update of sm,om;

  if v_actor_store_role is null then
    raise exception 'You do not have active access to this store' using errcode='42501';
  end if;
  if v_actor_store_role not in ('owner','admin','manager') then
    raise exception 'Only a store owner, admin or manager can invite store staff' using errcode='42501';
  end if;
  if p_role in ('owner','admin') and v_actor_store_role<>'owner' and v_actor_org_role<>'owner' then
    raise exception 'Only a store owner can invite a store owner or admin' using errcode='42501';
  end if;
  if v_actor_store_role='manager' and p_role not in ('cashier','stock_manager','viewer') then
    raise exception 'Managers can invite only cashier, stock manager or viewer roles' using errcode='42501';
  end if;
  if v_actor_store_role='admin' and p_role in ('owner','admin') then
    raise exception 'Store admins cannot invite another owner or admin' using errcode='42501';
  end if;

  if exists (
    select 1 from auth.users u
    join public.store_memberships sm on sm.user_id=u.id
    where sm.store_id=p_store_id and lower(u.email)=v_email
      and sm.status in ('active','invited','suspended')
  ) then
    raise exception 'This user already has store access or a suspended membership. Manage the existing membership instead.' using errcode='23505';
  end if;

  insert into public.store_invitations(store_id,organization_id,email,role,status,invited_by,expires_at)
  values(p_store_id,v_org_id,v_email,p_role,'pending',v_actor,now()+interval '7 days')
  on conflict (store_id,email) where status='pending'
  do update set role=excluded.role,invited_by=excluded.invited_by,
                expires_at=excluded.expires_at,updated_at=now()
  returning id into v_id;
  return v_id;
end;
$function$;

create or replace function public.accept_lokli_store_email_invitations()
returns integer
language plpgsql security definer set search_path=''
as $function$
declare
  v_user uuid:=auth.uid();
  v_email text;
  v_confirmed timestamptz;
  i record;
  v_org_status text;
  v_store_status text;
  v_count integer:=0;
begin
  if v_user is null then raise exception 'Authentication required' using errcode='28000'; end if;
  select lower(u.email),u.email_confirmed_at into v_email,v_confirmed
  from auth.users u where u.id=v_user;
  if v_email is null or v_confirmed is null then return 0; end if;

  for i in
    select si.* from public.store_invitations si
    where si.email=v_email and si.status='pending' and si.expires_at>now()
    order by si.created_at for update
  loop
    perform 1 from public.organizations o where o.id=i.organization_id for update;
    if not found then
      update public.store_invitations set status='expired',updated_at=now() where id=i.id;
      continue;
    end if;

    select om.status into v_org_status
    from public.organization_memberships om
    where om.organization_id=i.organization_id and om.user_id=v_user
    for update;

    if v_org_status='suspended' then
      raise exception 'Your organisation access is suspended. Contact the organisation owner.' using errcode='42501';
    elsif v_org_status='invited' then
      update public.organization_memberships
      set role='staff',status='active',updated_at=now()
      where organization_id=i.organization_id and user_id=v_user;
    elsif v_org_status is null then
      insert into public.organization_memberships(organization_id,user_id,role,status,invited_by)
      values(i.organization_id,v_user,'staff','active',i.invited_by);
    end if;

    select sm.status into v_store_status
    from public.store_memberships sm
    where sm.store_id=i.store_id and sm.user_id=v_user
    for update;

    if v_store_status='suspended' then
      raise exception 'Your access to this store is suspended. Contact the store owner.' using errcode='42501';
    elsif v_store_status='invited' then
      update public.store_memberships
      set role=i.role,status='active',updated_at=now()
      where store_id=i.store_id and user_id=v_user;
    elsif v_store_status is null then
      insert into public.store_memberships(store_id,organization_id,user_id,role,status,created_by)
      values(i.store_id,i.organization_id,v_user,i.role,'active',i.invited_by);
    end if;

    update public.store_invitations
    set status='accepted',accepted_by=v_user,accepted_at=now(),updated_at=now()
    where id=i.id;
    v_count:=v_count+1;
  end loop;

  update public.store_invitations set status='expired',updated_at=now()
  where email=v_email and status='pending' and expires_at<=now();
  return v_count;
end;
$function$;

create or replace function public.list_lokli_store_team_members(p_store_id uuid)
returns table(
  membership_id uuid, store_id uuid, user_id uuid, email text, full_name text,
  role text, status text, created_at timestamptz
)
language plpgsql security definer set search_path=''
as $function$
declare v_actor uuid:=auth.uid();
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
  if not exists (
    select 1 from public.store_memberships sm
    join public.organization_memberships om
      on om.organization_id=sm.organization_id and om.user_id=sm.user_id
    where sm.store_id=p_store_id and sm.user_id=v_actor
      and sm.status='active' and om.status='active'
      and sm.role in ('owner','admin','manager')
  ) then
    raise exception 'Only active store owners, admins or managers can view this store team' using errcode='42501';
  end if;
  return query
  select sm.id,sm.store_id,sm.user_id,u.email,p.full_name,sm.role,sm.status,sm.created_at
  from public.store_memberships sm
  join auth.users u on u.id=sm.user_id
  left join public.profiles p on p.id=sm.user_id
  where sm.store_id=p_store_id
  order by case sm.role when 'owner' then 1 when 'admin' then 2 when 'manager' then 3 else 4 end,sm.created_at;
end;
$function$;

create or replace function public.list_lokli_store_invitations(p_store_id uuid)
returns table(
  invitation_id uuid, store_id uuid, email text, role text, status text,
  expires_at timestamptz, created_at timestamptz
)
language plpgsql security definer set search_path=''
as $function$
declare v_actor uuid:=auth.uid(); v_actor_role text;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
  select sm.role into v_actor_role
  from public.store_memberships sm
  join public.organization_memberships om
    on om.organization_id=sm.organization_id and om.user_id=sm.user_id
  where sm.store_id=p_store_id and sm.user_id=v_actor
    and sm.status='active' and om.status='active';
  if v_actor_role is null or v_actor_role not in ('owner','admin','manager') then
    raise exception 'You cannot view invitations for this store' using errcode='42501';
  end if;
  return query
  select si.id,si.store_id,si.email,si.role,si.status,si.expires_at,si.created_at
  from public.store_invitations si where si.store_id=p_store_id
  order by si.created_at desc;
end;
$function$;

create or replace function public.manage_lokli_store_member(
  p_store_id uuid, p_membership_id uuid,
  p_new_role text default null, p_new_status text default null
)
returns boolean
language plpgsql security definer set search_path=''
as $function$
declare
  v_actor uuid:=auth.uid();
  v_actor_store_role text;
  v_actor_org_role text;
  v_target_role text;
  v_target_status text;
  v_target_user uuid;
  v_owner_count integer;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
  if p_new_role is null and p_new_status is null then
    raise exception 'Provide a role or status change' using errcode='22023';
  end if;
  if p_new_role is not null and p_new_role not in ('owner','admin','manager','cashier','stock_manager','viewer') then
    raise exception 'Invalid store role' using errcode='22023';
  end if;
  if p_new_status is not null and p_new_status not in ('active','suspended') then
    raise exception 'Status must be active or suspended' using errcode='22023';
  end if;

  select sm.role,om.role into v_actor_store_role,v_actor_org_role
  from public.store_memberships sm
  join public.organization_memberships om
    on om.organization_id=sm.organization_id and om.user_id=sm.user_id
  where sm.store_id=p_store_id and sm.user_id=v_actor
    and sm.status='active' and om.status='active'
  for update of sm,om;
  if v_actor_store_role is null then
    raise exception 'You do not have active access to this store' using errcode='42501';
  end if;

  select sm.role,sm.status,sm.user_id into v_target_role,v_target_status,v_target_user
  from public.store_memberships sm
  where sm.id=p_membership_id and sm.store_id=p_store_id
  for update;
  if not found then raise exception 'Store team member not found' using errcode='P0002'; end if;

  if v_actor_store_role='manager' then
    if v_target_role in ('owner','admin','manager') then
      raise exception 'Managers cannot change owner, admin or manager access' using errcode='42501';
    end if;
    if p_new_role is not null and p_new_role not in ('cashier','stock_manager','viewer') then
      raise exception 'Managers can assign only cashier, stock manager or viewer roles' using errcode='42501';
    end if;
  elsif v_actor_store_role='admin' and v_actor_org_role<>'owner' then
    if v_target_role in ('owner','admin') or p_new_role in ('owner','admin') then
      raise exception 'Only a store owner can manage owner or admin roles' using errcode='42501';
    end if;
  elsif v_actor_store_role<>'owner' and v_actor_org_role<>'owner' then
    raise exception 'Only a store owner, admin or manager can manage this team' using errcode='42501';
  end if;

  if v_target_role='owner' and (
    (p_new_role is not null and p_new_role<>'owner')
    or (p_new_status is not null and p_new_status<>'active')
  ) then
    select count(*) into v_owner_count
    from public.store_memberships sm
    join public.organization_memberships om
      on om.organization_id=sm.organization_id and om.user_id=sm.user_id
    where sm.store_id=p_store_id and sm.role='owner'
      and sm.status='active' and om.status='active';
    if v_owner_count<=1 then
      raise exception 'A store must always have at least one active owner' using errcode='23514';
    end if;
  end if;

  update public.store_memberships
  set role=coalesce(p_new_role,role),
      status=coalesce(p_new_status,status),
      updated_at=now()
  where id=p_membership_id and store_id=p_store_id;
  return true;
end;
$function$;

create or replace function public.revoke_lokli_store_invitation(p_invitation_id uuid)
returns boolean
language plpgsql security definer set search_path=''
as $function$
declare
  v_actor uuid:=auth.uid();
  v_actor_role text;
  v_target_role text;
  v_updated integer;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
  select sm.role into v_actor_role
  from public.store_memberships sm
  join public.organization_memberships om
    on om.organization_id=sm.organization_id and om.user_id=sm.user_id
  join public.store_invitations si on si.store_id=sm.store_id
  where si.id=p_invitation_id and sm.user_id=v_actor
    and sm.status='active' and om.status='active'
  for update of sm;
  select si.role into v_target_role from public.store_invitations si where si.id=p_invitation_id;
  if v_actor_role is null or v_actor_role not in ('owner','admin','manager') then
    raise exception 'You cannot revoke invitations for this store' using errcode='42501';
  end if;
  if v_actor_role='manager' and v_target_role in ('owner','admin','manager') then
    raise exception 'Managers cannot revoke owner, admin or manager invitations' using errcode='42501';
  end if;
  if v_actor_role='admin' and v_target_role in ('owner','admin') then
    raise exception 'Only a store owner can revoke owner or admin invitations' using errcode='42501';
  end if;
  update public.store_invitations set status='revoked',updated_at=now()
  where id=p_invitation_id and status='pending';
  get diagnostics v_updated=row_count;
  return v_updated=1;
end;
$function$;

revoke all on function public.create_lokli_store_email_invitation(uuid,text,text) from public,anon;
revoke all on function public.accept_lokli_store_email_invitations() from public,anon;
revoke all on function public.list_lokli_store_team_members(uuid) from public,anon;
revoke all on function public.list_lokli_store_invitations(uuid) from public,anon;
revoke all on function public.manage_lokli_store_member(uuid,uuid,text,text) from public,anon;
revoke all on function public.revoke_lokli_store_invitation(uuid) from public,anon;
grant execute on function public.create_lokli_store_email_invitation(uuid,text,text) to authenticated;
grant execute on function public.accept_lokli_store_email_invitations() to authenticated;
grant execute on function public.list_lokli_store_team_members(uuid) to authenticated;
grant execute on function public.list_lokli_store_invitations(uuid) to authenticated;
grant execute on function public.manage_lokli_store_member(uuid,uuid,text,text) to authenticated;
grant execute on function public.revoke_lokli_store_invitation(uuid) to authenticated;