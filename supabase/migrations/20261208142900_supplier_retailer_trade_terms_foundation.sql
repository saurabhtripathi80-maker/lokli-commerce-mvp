-- Foundation schema for versioned supplier-retailer commercial terms.
-- Direct client access is denied until scoped RPCs and policies are introduced.
create table if not exists public.supplier_retailer_trade_terms (
  id uuid primary key default gen_random_uuid(),
  supplier_organization_id uuid not null references public.organizations(id) on delete restrict,
  retailer_organization_id uuid not null references public.organizations(id) on delete restrict,
  status text not null default 'pending'
    check (status in ('pending','accepted','rejected','revoked','expired')),
  payment_mode text not null default 'cash'
    check (payment_mode in ('cash','credit')),
  credit_days integer not null default 0 check (credit_days between 0 and 365),
  credit_limit_paise bigint not null default 0 check (credit_limit_paise >= 0),
  cash_discount_percent numeric(5,2) not null default 0
    check (cash_discount_percent between 0 and 100),
  cash_discount_within_days integer not null default 0
    check (cash_discount_within_days between 0 and 365),
  trade_discount_percent numeric(5,2) not null default 0
    check (trade_discount_percent between 0 and 100),
  minimum_order_value_paise bigint not null default 0
    check (minimum_order_value_paise >= 0),
  freight_terms text,
  returns_policy text,
  valid_from date not null default current_date,
  valid_until date,
  responded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (valid_until is null or valid_until >= valid_from),
  check (payment_mode <> 'credit' or (credit_days > 0 and credit_limit_paise > 0))
);

create index if not exists supplier_retailer_trade_terms_lookup_idx
  on public.supplier_retailer_trade_terms
    (supplier_organization_id, retailer_organization_id, status, valid_from, valid_until);
create index if not exists supplier_retailer_trade_terms_retailer_idx
  on public.supplier_retailer_trade_terms
    (retailer_organization_id, supplier_organization_id, created_at desc);

alter table public.purchase_orders
  add column if not exists trade_terms_id uuid
    references public.supplier_retailer_trade_terms(id) on delete set null,
  add column if not exists payment_mode_snapshot text,
  add column if not exists credit_days_snapshot integer,
  add column if not exists credit_limit_paise_snapshot bigint,
  add column if not exists cash_discount_percent_snapshot numeric(5,2),
  add column if not exists cash_discount_within_days_snapshot integer,
  add column if not exists trade_discount_percent_snapshot numeric(5,2),
  add column if not exists minimum_order_value_paise_snapshot bigint,
  add column if not exists freight_terms_snapshot text,
  add column if not exists returns_policy_snapshot text;

create index if not exists purchase_orders_trade_terms_exposure_idx
  on public.purchase_orders (trade_terms_id, supplier_organization_id, buyer_organization_id, status)
  where trade_terms_id is not null;

alter table public.supplier_retailer_trade_terms enable row level security;
revoke all on table public.supplier_retailer_trade_terms from public, anon, authenticated;
