-- Fix the Team & Access listing RPC's varchar-to-text return mismatch.
-- Keep the existing store-scoped authorization gate and expose no direct table access.
create or replace function public.list_lokli_store_team_members(p_store_id uuid)
returns table(
  membership_id uuid,
  store_id uuid,
  user_id uuid,
  email text,
  full_name text,
  role text,
  status text,
  created_at timestamptz
)
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode='28000';
  end if;

  if not exists (
    select 1
    from public.store_memberships sm
    join public.organization_memberships om
      on om.organization_id=sm.organization_id
     and om.user_id=sm.user_id
    where sm.store_id=p_store_id
      and sm.user_id=v_actor
      and sm.status='active'
      and om.status='active'
      and sm.role in ('owner','admin','manager')
  ) then
    raise exception 'Only active store owners, admins or managers can view this store team'
      using errcode='42501';
  end if;

  return query
  select
    sm.id,
    sm.store_id,
    sm.user_id,
    u.email::text,
    p.full_name::text,
    sm.role::text,
    sm.status::text,
    sm.created_at
  from public.store_memberships sm
  join auth.users u on u.id=sm.user_id
  left join public.profiles p on p.id=sm.user_id
  where sm.store_id=p_store_id
  order by
    case sm.role
      when 'owner' then 1
      when 'admin' then 2
      when 'manager' then 3
      else 4
    end,
    sm.created_at;
end;
$function$;

revoke all on function public.list_lokli_store_team_members(uuid) from public,anon;
grant execute on function public.list_lokli_store_team_members(uuid) to authenticated;
