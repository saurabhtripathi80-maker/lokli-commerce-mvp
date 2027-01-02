-- Expose the dev-only Company Admin test-mode latch to service-role Edge Functions.
-- The underlying private table remains inaccessible to browser roles.
create or replace function public.lokli_company_admin_test_mode_enabled()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from private.company_admin_test_mode
    where singleton = true and enabled = true
  );
$function$;

revoke all on function public.lokli_company_admin_test_mode_enabled() from public, anon, authenticated;
grant execute on function public.lokli_company_admin_test_mode_enabled() to service_role;
