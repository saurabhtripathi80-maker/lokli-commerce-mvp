-- Retire the previous owner-email OTP bootstrap entry points.
-- The new test-phase flow uses password auth and a dev-only access flag.

revoke all on function public.claim_lokli_company_admin_bootstrap(text) from public, anon, authenticated;
revoke all on function public.lokli_company_admin_bootstrap_ready() from public, anon, authenticated;
revoke all on function public.lokli_company_admin_bootstrap_email_matches(text) from public, anon, authenticated;
