-- Email-based invitations are accepted only after the invited email is verified.
create table if not exists public.organization_invitations (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references public.organizations(id) on delete restrict,
 email text not null,
 role text not null check(role in ('owner','admin','manager','staff','viewer')),
 status text not null default 'pending' check(status in ('pending','accepted','revoked','expired')),
 invited_by uuid references auth.users(id) on delete set null,
 accepted_by uuid references auth.users(id) on delete set null,
 expires_at timestamptz not null default(now()+interval '7 days'),
 accepted_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 constraint organization_invitations_email_normalized check(email=lower(btrim(email)))
);
create unique index if not exists organization_invitations_one_pending_per_email on public.organization_invitations(organization_id,email) where status='pending';
create index if not exists organization_invitations_email_pending_idx on public.organization_invitations(email,expires_at) where status='pending';
alter table public.organization_invitations enable row level security;

create or replace function public.create_lokli_organization_email_invitation(p_organization_id uuid,p_email text,p_role text default 'staff')
returns uuid language plpgsql security definer set search_path=''
as $$
declare v_actor uuid:=auth.uid(); v_actor_role text; v_email text:=lower(btrim(coalesce(p_email,''))); v_id uuid;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 if v_email !~ '^[a-z0-9._%+-]+@[a-z0-9.-]+\\.[a-z]{2,}$' then raise exception 'Enter a valid email address' using errcode='22023'; end if;
 if p_role is null or p_role not in ('owner','admin','manager','staff','viewer') then raise exception 'Invalid organization role' using errcode='22023'; end if;
 perform 1 from public.organizations where id=p_organization_id for update;
 if not found then raise exception 'Organization not found' using errcode='P0002'; end if;
 select role into v_actor_role from public.organization_memberships where organization_id=p_organization_id and user_id=v_actor and status='active' for update;
 if v_actor_role is null or v_actor_role not in ('owner','admin') then raise exception 'Only an active organization owner or admin can invite members' using errcode='42501'; end if;
 if p_role in ('owner','admin') and v_actor_role<>'owner' then raise exception 'Only an organization owner can invite an owner or admin' using errcode='42501'; end if;
 if exists(select 1 from auth.users u join public.organization_memberships om on om.user_id=u.id where om.organization_id=p_organization_id and lower(u.email)=v_email and om.status in ('active','invited')) then
  raise exception 'This user is already a member or has a pending membership' using errcode='23505';
 end if;
 insert into public.organization_invitations(organization_id,email,role,status,invited_by,expires_at)
 values(p_organization_id,v_email,p_role,'pending',v_actor,now()+interval '7 days')
 on conflict(organization_id,email) where status='pending'
 do update set role=excluded.role,invited_by=excluded.invited_by,expires_at=excluded.expires_at,updated_at=now()
 returning id into v_id;
 return v_id;
end $$;

create or replace function public.accept_lokli_organization_email_invitations()
returns integer language plpgsql security definer set search_path=''
as $$
declare v_user uuid:=auth.uid(); v_email text; v_confirmed timestamptz; v_count integer:=0; i record; v_status text;
begin
 if v_user is null then raise exception 'Authentication required' using errcode='28000'; end if;
 select lower(email),email_confirmed_at into v_email,v_confirmed from auth.users where id=v_user;
 if v_email is null or v_confirmed is null then return 0; end if;
 for i in select * from public.organization_invitations where email=v_email and status='pending' and expires_at>now() order by created_at for update loop
  select status into v_status from public.organization_memberships where organization_id=i.organization_id and user_id=v_user for update;
  if v_status is null then
   insert into public.organization_memberships(organization_id,user_id,role,status,invited_by) values(i.organization_id,v_user,i.role,'active',i.invited_by);
   v_count:=v_count+1;
  elsif v_status='invited' then
   update public.organization_memberships set role=i.role,status='active',invited_by=i.invited_by,updated_at=now() where organization_id=i.organization_id and user_id=v_user;
   v_count:=v_count+1;
  end if;
  update public.organization_invitations set status='accepted',accepted_by=v_user,accepted_at=now(),updated_at=now() where id=i.id;
 end loop;
 update public.organization_invitations set status='expired',updated_at=now() where email=v_email and status='pending' and expires_at<=now();
 return v_count;
end $$;

create or replace function public.list_lokli_organization_invitations(p_organization_id uuid)
returns table(invitation_id uuid,email text,role text,status text,expires_at timestamptz,created_at timestamptz)
language plpgsql security definer set search_path=''
as $$
declare v_actor uuid:=auth.uid();
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 if not exists(select 1 from public.organization_memberships where organization_id=p_organization_id and user_id=v_actor and status='active' and role in ('owner','admin')) then
  raise exception 'Only an active organization owner or admin can view invitations' using errcode='42501';
 end if;
 return query select id,email,role,status,expires_at,created_at from public.organization_invitations where organization_id=p_organization_id order by created_at desc;
end $$;

create or replace function public.revoke_lokli_organization_invitation(p_invitation_id uuid)
returns boolean language plpgsql security definer set search_path=''
as $$
declare v_actor uuid:=auth.uid(); v_org uuid; v_role text;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 select organization_id into v_org from public.organization_invitations where id=p_invitation_id and status='pending' for update;
 if v_org is null then return false; end if;
 select role into v_role from public.organization_memberships where organization_id=v_org and user_id=v_actor and status='active';
 if v_role is null or v_role not in ('owner','admin') then raise exception 'Only an active organization owner or admin can revoke invitations' using errcode='42501'; end if;
 update public.organization_invitations set status='revoked',updated_at=now() where id=p_invitation_id;
 return true;
end $$;

revoke all on function public.create_lokli_organization_email_invitation(uuid,text,text) from public,anon;
revoke all on function public.accept_lokli_organization_email_invitations() from public,anon;
revoke all on function public.list_lokli_organization_invitations(uuid) from public,anon;
revoke all on function public.revoke_lokli_organization_invitation(uuid) from public,anon;
grant execute on function public.create_lokli_organization_email_invitation(uuid,text,text) to authenticated;
grant execute on function public.accept_lokli_organization_email_invitations() to authenticated;
grant execute on function public.list_lokli_organization_invitations(uuid) to authenticated;
grant execute on function public.revoke_lokli_organization_invitation(uuid) to authenticated;