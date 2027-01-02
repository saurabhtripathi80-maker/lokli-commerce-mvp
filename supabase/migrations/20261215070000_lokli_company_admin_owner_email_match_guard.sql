-- Prevent the public first-owner setup form from sending OTPs to arbitrary addresses.
-- Only a boolean is returned; owner contact data remains private.
create or replace function public.lokli_company_admin_bootstrap_email_matches(p_email text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from private.company_admin_bootstrap_owner o
    where o.singleton = true
      and o.consumed_at is null
      and o.owner_email = lower(btrim(coalesce(p_email, '')))
  )
  and not exists (
    select 1 from private.company_admin_bootstrap_state s
    where s.singleton = true and s.completed_at is not null
  )
  and not exists (
    select 1 from private.company_admin_grants g
    where g.staff_role = 'super_admin'
      and g.grant_status = 'active'
      and g.revoked_at is null
  );
$function$;

revoke all on function public.lokli_company_admin_bootstrap_email_matches(text) from public;
grant execute on function public.lokli_company_admin_bootstrap_email_matches(text) to anon, authenticated;

comment on function public.lokli_company_admin_bootstrap_email_matches(text) is
  'Returns only whether a submitted email is eligible for the one-time company owner OTP flow; never returns the configured email or other owner PII.';
