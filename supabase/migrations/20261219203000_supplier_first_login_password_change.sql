-- Supplier credentials are provisioned by Company Admin.
-- Every newly issued and existing supplier login must change its temporary
-- password before entering the Supplier workspace.
alter table public.supplier_login_accounts
  add column if not exists must_change_password boolean not null default true;

comment on column public.supplier_login_accounts.must_change_password
  is 'True until the supplier changes the Admin-issued temporary password on first login.';
