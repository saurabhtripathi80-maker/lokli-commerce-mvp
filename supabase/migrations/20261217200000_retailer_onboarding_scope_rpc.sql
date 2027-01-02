-- Allow retailer owners/admins to discover their own pending/draft stores
-- for onboarding only. This RPC grants no operational data or write permissions.

create or replace function public.get_lokli_retailer_onboarding_scopes_v1()
returns table (
  organization_id uuid,
  organization_name text,
  organization_role text,
  organization_status text,
  store_id uuid,
  store_name text,
  store_role text,
  store_status text
)
language sql
stable
security definer
set search_path = ''
as $function$
  select o.id, o.name, om.role, o.status, s.id, s.name, sm.role, s.status
  from public.organization_memberships om
  join public.organizations o on o.id = om.organization_id
  join public.store_memberships sm
    on sm.organization_id = o.id and sm.user_id = om.user_id
  join public.stores s
    on s.id = sm.store_id and s.organization_id = sm.organization_id
  where (select auth.uid()) is not null
    and om.user_id = (select auth.uid())
    and om.status = 'active'
    and om.role in ('owner', 'admin')
    and sm.status = 'active'
    and o.organization_type = 'retailer'
    and o.status in ('pending', 'active')
    and s.status in ('draft', 'active')
  order by o.name, s.name, s.id;
$function$;

revoke all on function public.get_lokli_retailer_onboarding_scopes_v1() from public, anon;
grant execute on function public.get_lokli_retailer_onboarding_scopes_v1() to authenticated;
