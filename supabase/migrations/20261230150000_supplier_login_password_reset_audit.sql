-- Audit supplier password resets without storing any credential material.
create table if not exists public.supplier_login_password_reset_audit (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  auth_user_id uuid not null,
  old_username text not null,
  username text not null,
  reset_by uuid not null,
  created_at timestamptz not null default now()
);

create index if not exists supplier_login_password_reset_audit_org_created_idx
  on public.supplier_login_password_reset_audit (organization_id, created_at desc);

alter table public.supplier_login_password_reset_audit enable row level security;
revoke all on public.supplier_login_password_reset_audit from public, anon, authenticated;
grant all on public.supplier_login_password_reset_audit to service_role;
