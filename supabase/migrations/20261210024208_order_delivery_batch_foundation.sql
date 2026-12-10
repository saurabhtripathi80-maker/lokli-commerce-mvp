begin;

alter table public.store_order_items
  add constraint store_order_items_id_order_store_unique
  unique (id, store_order_id, store_id);

create table public.store_order_delivery_batches (
  id uuid primary key default gen_random_uuid(),
  store_order_id uuid not null,
  store_id uuid not null,
  batch_number integer not null check (batch_number > 0),
  status text not null default 'staged'
    check (status in ('staged','out_for_delivery','delivered','cancelled')),
  delivery_assignee_user_id uuid,
  note text check (note is null or char_length(note) <= 500),
  created_by uuid not null,
  dispatched_at timestamptz,
  delivered_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint store_order_delivery_batches_order_fk
    foreign key (store_order_id, store_id)
    references public.store_orders (id, store_id) on delete restrict,
  constraint store_order_delivery_batches_number_unique
    unique (store_order_id, batch_number),
  constraint store_order_delivery_batches_id_order_store_unique
    unique (id, store_order_id, store_id),
  constraint store_order_delivery_batches_timestamps_check
    check (
      (status <> 'out_for_delivery' or dispatched_at is not null)
      and (status <> 'delivered' or (dispatched_at is not null and delivered_at is not null))
    )
);

create table public.store_order_delivery_batch_items (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null,
  store_order_id uuid not null,
  store_id uuid not null,
  store_order_item_id uuid not null,
  quantity numeric(14,3) not null check (quantity > 0),
  delivered_quantity numeric(14,3) not null default 0
    check (delivered_quantity >= 0 and delivered_quantity <= quantity),
  status text not null default 'pending'
    check (status in ('pending','delivered','failed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint store_order_delivery_batch_items_batch_fk
    foreign key (batch_id, store_order_id, store_id)
    references public.store_order_delivery_batches (id, store_order_id, store_id)
    on delete restrict,
  constraint store_order_delivery_batch_items_order_item_fk
    foreign key (store_order_item_id, store_order_id, store_id)
    references public.store_order_items (id, store_order_id, store_id)
    on delete restrict,
  constraint store_order_delivery_batch_items_unique
    unique (batch_id, store_order_item_id),
  constraint store_order_delivery_batch_items_delivery_qty_check
    check (
      (status = 'delivered' and delivered_quantity = quantity)
      or (status <> 'delivered' and delivered_quantity < quantity)
    )
);

create table public.store_order_delivery_batch_verifications (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null,
  store_order_id uuid not null,
  store_id uuid not null,
  customer_id uuid not null,
  otp_salt bytea not null,
  otp_hash bytea not null,
  otp_expires_at timestamptz not null,
  otp_attempt_count integer not null default 0
    check (otp_attempt_count between 0 and 5),
  verified_at timestamptz,
  verified_by uuid,
  proof_storage_path text,
  recipient_name text check (recipient_name is null or char_length(recipient_name) <= 120),
  delivery_note text check (delivery_note is null or char_length(delivery_note) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint store_order_delivery_batch_verifications_batch_fk
    foreign key (batch_id, store_order_id, store_id)
    references public.store_order_delivery_batches (id, store_order_id, store_id)
    on delete restrict,
  constraint store_order_delivery_batch_verifications_unique
    unique (batch_id)
);

create index store_order_delivery_batches_order_idx
  on public.store_order_delivery_batches (store_order_id, store_id, batch_number);
create index store_order_delivery_batch_items_order_idx
  on public.store_order_delivery_batch_items (store_order_id, store_id, store_order_item_id);
create index store_order_delivery_batch_verifications_order_idx
  on public.store_order_delivery_batch_verifications (store_order_id, store_id);

alter table public.store_order_delivery_batches enable row level security;
alter table public.store_order_delivery_batch_items enable row level security;
alter table public.store_order_delivery_batch_verifications enable row level security;

revoke all on public.store_order_delivery_batches from public, anon, authenticated;
revoke all on public.store_order_delivery_batch_items from public, anon, authenticated;
revoke all on public.store_order_delivery_batch_verifications from public, anon, authenticated;

comment on table public.store_order_delivery_batches is
  'Private delivery-batch ledger. Access only through authorized server-side RPCs; no direct client table access.';
comment on table public.store_order_delivery_batch_items is
  'Private per-order-line quantities assigned to a delivery batch. RPCs must validate cumulative quantities against accepted order quantities.';
comment on table public.store_order_delivery_batch_verifications is
  'Private per-batch OTP and proof metadata. Never expose OTP hashes or salts to client roles.';

commit;