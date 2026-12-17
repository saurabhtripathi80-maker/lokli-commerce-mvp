-- Remove anonymous access to the owner-email eligibility oracle.
-- The owner claim itself remains protected by authenticated identity and verified-email checks.
revoke execute on function public.lokli_company_admin_bootstrap_email_matches(text) from public, anon;
grant execute on function public.lokli_company_admin_bootstrap_email_matches(text) to authenticated;
