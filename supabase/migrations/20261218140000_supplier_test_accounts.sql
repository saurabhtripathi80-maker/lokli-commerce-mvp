-- Supplier credentials are issued only by Company Admin during dev test mode.
create table if not exists public.supplier_login_accounts (
  id uuid primary key default gen_random_uuid(),
  username text not null unique check (username ~ '^[A-Z0-9]{9}$'),
  auth_user_id uuid not null unique references auth.users(id) on delete restrict,
  organization_id uuid not null unique references public.organizations(id) on delete restrict,
  created_by uuid not null references auth.users(id) on delete restrict,
  status text not null default 'active' check (status in ('active','suspended')),
  created_at timestamptz not null default now()
);

alter table public.supplier_login_accounts enable row level security;
revoke all on public.supplier_login_accounts from public, anon, authenticated;
grant select on public.supplier_login_accounts to authenticated;
drop policy if exists supplier_login_accounts_admin_read on public.supplier_login_accounts;
create policy supplier_login_accounts_admin_read
on public.supplier_login_accounts
for select to authenticated
using (coalesce(public.get_lokli_company_admin_grant() ->> 'staff_role', '') = 'super_admin');

grant usage on schema private to service_role;
grant select on private.company_admin_test_mode to service_role;

create or replace function public.lokli_supplier_test_mode_enabled()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $function$
  select exists (
    select 1 from private.company_admin_test_mode
    where singleton = true and enabled = true
  );
$function$;
revoke all on function public.lokli_supplier_test_mode_enabled() from public, anon, authenticated;
grant execute on function public.lokli_supplier_test_mode_enabled() to service_role;

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if coalesce(new.raw_app_meta_data ->> 'lokli_identity_type', '') in ('company_staff', 'supplier') then
    return new;
  end if;

  insert into public.profiles (id, full_name, phone, role, account_status)
  values (
    new.id,
    coalesce(
      nullif(new.raw_user_meta_data ->> 'full_name', ''),
      nullif(new.raw_user_meta_data ->> 'name', '')
    ),
    new.phone,
    'customer',
    'active'
  )
  on conflict (id) do nothing;

  return new;
end;
$function$;

revoke all on function public.handle_new_auth_user() from public, anon, authenticated;
