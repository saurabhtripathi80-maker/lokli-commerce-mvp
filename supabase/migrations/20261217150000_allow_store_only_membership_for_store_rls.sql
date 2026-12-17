-- Allow an active store membership to authorize store-scoped RLS checks
-- without requiring a second organization-level membership.
--
-- The caller identity remains auth.uid(); store_memberships must be active,
-- the requested role must match, and the membership's organization_id must
-- match the actual store row. This function deliberately does not grant
-- organization-level privileges or infer access from email/legacy identity.

create or replace function private.has_store_role(
  p_store_id uuid,
  p_allowed_roles text[]
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select coalesce(
    (select auth.uid()) is not null
    and exists (
      select 1
      from public.store_memberships sm
      join public.stores s
        on s.id = sm.store_id
       and s.organization_id = sm.organization_id
      where sm.store_id = p_store_id
        and sm.user_id = (select auth.uid())
        and sm.status = 'active'
        and sm.role = any(p_allowed_roles)
    ),
    false
  );
$function$;

-- Preserve the existing execution boundary: authenticated callers only.
revoke all on function private.has_store_role(uuid, text[]) from public, anon;
grant execute on function private.has_store_role(uuid, text[]) to authenticated;
