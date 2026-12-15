-- Keep the exposed wrapper invoker-rights. The private implementation remains
-- SECURITY DEFINER in the non-exposed private schema and performs the fixed
-- mailbox / one-time latch checks itself.
create or replace function public.prepare_lokli_company_admin_bootstrap(p_email text)
returns boolean
language sql
security invoker
set search_path = ''
as $function$
  select private.prepare_company_admin_bootstrap(p_email);
$function$;

revoke all on function public.prepare_lokli_company_admin_bootstrap(text) from public, service_role;
grant execute on function public.prepare_lokli_company_admin_bootstrap(text) to anon, authenticated;

comment on function public.prepare_lokli_company_admin_bootstrap(text) is
  'Invoker-rights wrapper that prepares only the fixed company mailbox; the private implementation enforces the one-time bootstrap latch and does not grant Admin access.';
