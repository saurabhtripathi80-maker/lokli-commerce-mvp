-- Supplier identities are operational accounts, not customer wallet identities.
create or replace function private.create_lokli_wallet_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if coalesce(new.raw_app_meta_data ->> 'lokli_identity_type', '') in ('company_staff', 'supplier') then
    return new;
  end if;

  insert into public.wallet_accounts(user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  return new;
end;
$function$;

revoke all on function private.create_lokli_wallet_for_new_user() from public, anon, authenticated;
