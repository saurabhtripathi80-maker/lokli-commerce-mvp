-- Fix validation to match normalized lowercase invitation addresses.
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
 if exists(select 1 from auth.users u join public.organization_memberships om on om.user_id=u.id where om.organization_id=p_organization_id and lower(u.email)=v_email and om.status in ('active','invited')) then raise exception 'This user is already a member or has a pending membership' using errcode='23505'; end if;
 insert into public.organization_invitations(organization_id,email,role,status,invited_by,expires_at)
 values(p_organization_id,v_email,p_role,'pending',v_actor,now()+interval '7 days')
 on conflict(organization_id,email) where status='pending'
 do update set role=excluded.role,invited_by=excluded.invited_by,expires_at=excluded.expires_at,updated_at=now()
 returning id into v_id;
 return v_id;
end $$;