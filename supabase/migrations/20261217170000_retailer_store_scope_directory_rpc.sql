-- Resolve the authenticated user's active retailer stores without exposing
-- organization rows through the caller's ordinary organizations SELECT policy.
-- This is a read-only directory RPC: it grants no store operation permissions.

create or replace function public.get_lokli_retailer_store_scopes_v1()
returns table (
  organization_id uuid,
  organization_name text,
  organization_role text,
  store_id uuid,
  store_name text,
  store_role text
)
language sql
stable
security definer
set search_path = ''
as $function$
  select
    o.id,
    o.name,
    om.role,
    s.id,
    s.name,
    sm.role
  from public.store_memberships sm
  join public.stores s
    on s.id = sm.store_id
   and s.organization_id = sm.organization_id
  join public.organizations o
    on o.id = s.organization_id
  left join public.organization_memberships om
    on om.organization_id = o.id
   and om.user_id = (select auth.uid())
   and om.status = 'active'
  where (select auth.uid()) is not null
    and sm.user_id = (select auth.uid())
    and sm.status = 'active'
    and s.status = 'active'
    and o.organization_type = 'retailer'
    and o.status = 'active'
  order by o.name, s.name, s.id;
$function$;

revoke all on function public.get_lokli_retailer_store_scopes_v1() from public, anon;
grant execute on function public.get_lokli_retailer_store_scopes_v1() to authenticated;
