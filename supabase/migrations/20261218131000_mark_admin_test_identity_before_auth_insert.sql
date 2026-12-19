-- Keep Admin test identities separate from marketplace profiles and wallets.
-- The signup marker is accepted only while the private dev test-mode flag is on.

alter table private.company_admin_test_mode enable row level security;

create or replace function private.mark_company_admin_test_identity_before_auth_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if exists (
    select 1
    from private.company_admin_test_mode
    where singleton = true and enabled = true
  )
  and coalesce(new.raw_user_meta_data ->> 'lokli_signup_intent', '') = 'company_admin_test'
  then
    new.raw_app_meta_data := coalesce(new.raw_app_meta_data, '{}'::jsonb)
      || jsonb_build_object('lokli_identity_type', 'company_staff');
  end if;

  return new;
end;
$function$;

revoke all on function private.mark_company_admin_test_identity_before_auth_insert() from public, anon, authenticated;

drop trigger if exists company_admin_test_identity_mark_before_insert on auth.users;
create trigger company_admin_test_identity_mark_before_insert
before insert on auth.users
for each row
execute function private.mark_company_admin_test_identity_before_auth_insert();
