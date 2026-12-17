-- Verify the bootstrap eligibility helper is not callable anonymously.
do $$
declare
  v_function regprocedure := 'public.lokli_company_admin_bootstrap_email_matches(text)'::regprocedure;
begin
  if has_function_privilege('anon', v_function, 'EXECUTE') then
    raise exception 'Anonymous role must not execute the company-admin owner-email eligibility helper';
  end if;

  if not has_function_privilege('authenticated', v_function, 'EXECUTE') then
    raise exception 'Authenticated role must retain access for the verified owner bootstrap flow';
  end if;
end;
$$;
