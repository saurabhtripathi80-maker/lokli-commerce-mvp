create table if not exists public.online_payment_intents (
 id uuid primary key default gen_random_uuid(),
 checkout_group_id uuid not null references public.checkout_groups(id) on delete restrict,
 customer_id uuid not null references auth.users(id) on delete restrict,
 provider text not null check(provider in ('razorpay','cashfree')),
 provider_order_id text,
 provider_payment_id text,
 amount_paise bigint not null check(amount_paise>0),
 currency_code text not null default 'INR' check(currency_code='INR'),
 status text not null default 'created' check(status in ('created','pending','authorized','captured','failed','cancelled','expired','refunded')),
 idempotency_key uuid not null,
 expires_at timestamptz,
 authorized_at timestamptz,
 captured_at timestamptz,
 failed_at timestamptz,
 provider_metadata jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(customer_id,idempotency_key),
 unique(provider,provider_order_id),
 unique(provider,provider_payment_id)
);
create index if not exists online_payment_intents_checkout_idx on public.online_payment_intents(checkout_group_id,created_at desc);
create index if not exists online_payment_intents_customer_idx on public.online_payment_intents(customer_id,created_at desc);
alter table public.online_payment_intents enable row level security;
revoke all on public.online_payment_intents from anon,authenticated;
grant select on public.online_payment_intents to authenticated;
create policy online_payment_intents_customer_read on public.online_payment_intents for select to authenticated using(customer_id=(select auth.uid()));
create table if not exists public.payment_gateway_webhook_events (
 id uuid primary key default gen_random_uuid(),
 provider text not null check(provider in ('razorpay','cashfree')),
 provider_event_id text not null,
 event_type text not null,
 payment_intent_id uuid references public.online_payment_intents(id) on delete set null,
 payload_sha256 text not null check(payload_sha256 ~ '^[0-9a-f]{64}$'),
 signature_verified boolean not null default false,
 processing_status text not null default 'received' check(processing_status in ('received','processed','ignored','failed')),
 processing_error text,
 received_at timestamptz not null default now(),
 processed_at timestamptz,
 unique(provider,provider_event_id)
);
create index if not exists payment_gateway_webhook_events_status_idx on public.payment_gateway_webhook_events(processing_status,received_at);
alter table public.payment_gateway_webhook_events enable row level security;
revoke all on public.payment_gateway_webhook_events from public,anon,authenticated;
grant all on public.payment_gateway_webhook_events to service_role;
comment on table public.online_payment_intents is 'Provider-neutral online payment intent ledger. Provider API calls and signature verification remain server-side.';
comment on table public.payment_gateway_webhook_events is 'Private idempotent webhook inbox. Only trusted server-side webhook handlers may write or read events.';
