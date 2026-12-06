-- Lokli Wallet (non-transferable promo credits), store loyalty and group buying foundation.
create table public.wallet_accounts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  balance_paise bigint not null default 0 check (balance_paise >= 0),
  lifetime_credits_paise bigint not null default 0 check (lifetime_credits_paise >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.wallet_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  transaction_type text not null check (transaction_type in ('promotional_credit','refund_credit','redemption_debit','reversal')),
  amount_paise bigint not null check (amount_paise > 0),
  source_type text not null check (source_type in ('promotion','loyalty_redemption','order_refund','admin_adjustment')),
  source_id uuid,
  description text not null check (length(description) between 1 and 240),
  idempotency_key text not null unique,
  created_at timestamptz not null default now()
);
create index wallet_transactions_user_created_idx on public.wallet_transactions(user_id, created_at desc);
alter table public.wallet_accounts enable row level security;
alter table public.wallet_transactions enable row level security;
revoke all on public.wallet_accounts, public.wallet_transactions from public, anon, authenticated;
grant select on public.wallet_accounts, public.wallet_transactions to authenticated;
create policy wallet_accounts_read_own on public.wallet_accounts for select to authenticated using ((select auth.uid()) = user_id);
create policy wallet_transactions_read_own on public.wallet_transactions for select to authenticated using ((select auth.uid()) = user_id);
create or replace function private.create_lokli_wallet_for_new_user()
returns trigger language plpgsql security definer set search_path = ''
as $function$
begin
  insert into public.wallet_accounts(user_id) values (new.id) on conflict (user_id) do nothing;
  return new;
end;
$function$;
revoke all on function private.create_lokli_wallet_for_new_user() from public, anon, authenticated;
drop trigger if exists lokli_create_wallet_on_signup on auth.users;
create trigger lokli_create_wallet_on_signup after insert on auth.users for each row execute function private.create_lokli_wallet_for_new_user();
insert into public.wallet_accounts(user_id) select id from auth.users on conflict (user_id) do nothing;

create table public.store_loyalty_programs (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null unique references public.stores(id) on delete cascade,
  name text not null default 'Lokli Rewards' check (length(name) between 2 and 80),
  points_per_100_rupees integer not null default 1 check (points_per_100_rupees between 1 and 100),
  minimum_order_paise bigint not null default 0 check (minimum_order_paise >= 0),
  is_active boolean not null default true,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.store_loyalty_accounts (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  customer_id uuid not null references auth.users(id) on delete cascade,
  points_balance bigint not null default 0 check (points_balance >= 0),
  lifetime_points_earned bigint not null default 0 check (lifetime_points_earned >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(store_id, customer_id)
);
create table public.store_loyalty_transactions (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  customer_id uuid not null references auth.users(id) on delete cascade,
  order_id uuid references public.store_orders(id) on delete set null,
  points_delta bigint not null check (points_delta <> 0),
  description text not null check (length(description) between 1 and 240),
  created_at timestamptz not null default now(),
  unique(order_id, store_id, customer_id)
);
create index store_loyalty_accounts_customer_idx on public.store_loyalty_accounts(customer_id, updated_at desc);
create index store_loyalty_transactions_customer_idx on public.store_loyalty_transactions(customer_id, created_at desc);
alter table public.store_loyalty_programs enable row level security;
alter table public.store_loyalty_accounts enable row level security;
alter table public.store_loyalty_transactions enable row level security;
revoke all on public.store_loyalty_programs, public.store_loyalty_accounts, public.store_loyalty_transactions from public, anon, authenticated;
grant select, insert on public.store_loyalty_programs to authenticated;
grant update(name, points_per_100_rupees, minimum_order_paise, is_active, updated_at) on public.store_loyalty_programs to authenticated;
grant select on public.store_loyalty_accounts, public.store_loyalty_transactions to authenticated;
create policy loyalty_program_active_read on public.store_loyalty_programs for select to authenticated using (is_active or private.has_store_permission(store_id,'offers.manage'));
create policy loyalty_program_insert on public.store_loyalty_programs for insert to authenticated with check (private.has_store_permission(store_id,'offers.manage') and created_by = (select auth.uid()));
create policy loyalty_program_update on public.store_loyalty_programs for update to authenticated using (private.has_store_permission(store_id,'offers.manage')) with check (private.has_store_permission(store_id,'offers.manage'));
create policy loyalty_accounts_customer_read on public.store_loyalty_accounts for select to authenticated using ((select auth.uid()) = customer_id);
create policy loyalty_transactions_customer_read on public.store_loyalty_transactions for select to authenticated using ((select auth.uid()) = customer_id);

create or replace function private.award_lokli_store_loyalty_points()
returns trigger language plpgsql security definer set search_path = ''
as $function$
declare
  v_order public.store_orders%rowtype;
  v_rate integer;
  v_minimum bigint;
  v_amount bigint;
  v_points bigint;
  v_inserted_order uuid;
begin
  if new.new_status <> 'delivered' then return new; end if;
  select * into v_order from public.store_orders where id = new.store_order_id;
  if not found then return new; end if;
  select points_per_100_rupees, minimum_order_paise into v_rate, v_minimum from public.store_loyalty_programs where store_id = v_order.store_id and is_active = true;
  if not found then return new; end if;
  v_amount := coalesce(v_order.billed_total_paise, v_order.grand_total_paise);
  if v_amount < v_minimum then return new; end if;
  v_points := floor(v_amount::numeric / 10000)::bigint * v_rate;
  if v_points <= 0 then return new; end if;
  insert into public.store_loyalty_transactions(store_id, customer_id, order_id, points_delta, description)
  values (v_order.store_id, v_order.customer_id, v_order.id, v_points, 'Points earned on delivered order ' || v_order.order_number)
  on conflict (order_id, store_id, customer_id) do nothing returning order_id into v_inserted_order;
  if v_inserted_order is null then return new; end if;
  insert into public.store_loyalty_accounts(store_id, customer_id, points_balance, lifetime_points_earned)
  values (v_order.store_id, v_order.customer_id, v_points, v_points)
  on conflict (store_id, customer_id) do update
    set points_balance = public.store_loyalty_accounts.points_balance + excluded.points_balance,
        lifetime_points_earned = public.store_loyalty_accounts.lifetime_points_earned + excluded.lifetime_points_earned,
        updated_at = now();
  return new;
end;
$function$;
revoke all on function private.award_lokli_store_loyalty_points() from public, anon, authenticated;
drop trigger if exists lokli_award_store_loyalty_on_delivery on public.store_order_events;
create trigger lokli_award_store_loyalty_on_delivery after insert on public.store_order_events for each row execute function private.award_lokli_store_loyalty_points();

create table public.group_buy_campaigns (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  sku_id uuid not null references public.product_skus(id),
  product_name text not null check (length(product_name) between 1 and 160),
  pack_label text,
  regular_price_paise bigint not null check (regular_price_paise > 0),
  group_price_paise bigint not null check (group_price_paise > 0 and group_price_paise < regular_price_paise),
  minimum_participants integer not null check (minimum_participants between 2 and 1000),
  maximum_participants integer not null check (maximum_participants >= minimum_participants and maximum_participants <= 10000),
  participant_count integer not null default 0 check (participant_count >= 0 and participant_count <= maximum_participants),
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null,
  status text not null default 'draft' check (status in ('draft','active','threshold_met','completed','cancelled','expired')),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index group_buy_campaigns_active_idx on public.group_buy_campaigns(status, ends_at);
create index group_buy_campaigns_store_idx on public.group_buy_campaigns(store_id, created_at desc);
create table public.group_buy_members (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.group_buy_campaigns(id) on delete cascade,
  customer_id uuid not null references auth.users(id) on delete cascade,
  quantity integer not null default 1 check (quantity between 1 and 20),
  joined_at timestamptz not null default now(),
  unique(campaign_id, customer_id)
);
create index group_buy_members_customer_idx on public.group_buy_members(customer_id, joined_at desc);
alter table public.group_buy_campaigns enable row level security;
alter table public.group_buy_members enable row level security;
revoke all on public.group_buy_campaigns, public.group_buy_members from public, anon, authenticated;
grant select, insert on public.group_buy_campaigns to authenticated;
grant select on public.group_buy_members to authenticated;
create policy group_buy_campaign_read on public.group_buy_campaigns for select to authenticated using (status in ('active','threshold_met') or private.has_store_permission(store_id,'offers.manage'));
create policy group_buy_campaign_insert on public.group_buy_campaigns for insert to authenticated with check (private.has_store_permission(store_id,'offers.manage') and created_by = (select auth.uid()));
create policy group_buy_member_read_own on public.group_buy_members for select to authenticated using ((select auth.uid()) = customer_id);
create or replace function private.join_lokli_group_buy(p_campaign_id uuid, p_quantity integer default 1)
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare
  v_campaign public.group_buy_campaigns%rowtype;
  v_count integer;
  v_status text;
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  if p_quantity is null or p_quantity < 1 or p_quantity > 20 then raise exception 'Quantity must be between 1 and 20' using errcode = '22023'; end if;
  select * into v_campaign from public.group_buy_campaigns where id = p_campaign_id for update;
  if not found then raise exception 'Group deal not found' using errcode = 'P0002'; end if;
  if v_campaign.status <> 'active' or v_campaign.ends_at <= now() then raise exception 'This group deal is no longer active' using errcode = '22023'; end if;
  if v_campaign.participant_count >= v_campaign.maximum_participants then raise exception 'This group deal is full' using errcode = '22023'; end if;
  insert into public.group_buy_members(campaign_id, customer_id, quantity) values (p_campaign_id, v_user_id, p_quantity);
  select count(*)::integer into v_count from public.group_buy_members where campaign_id = p_campaign_id;
  v_status := case when v_count >= v_campaign.minimum_participants then 'threshold_met' else 'active' end;
  update public.group_buy_campaigns set participant_count = v_count, status = v_status, updated_at = now() where id = p_campaign_id;
  return jsonb_build_object('campaign_id', p_campaign_id, 'participant_count', v_count, 'status', v_status);
end;
$function$;
revoke all on function private.join_lokli_group_buy(uuid, integer) from public, anon, authenticated;
grant execute on function private.join_lokli_group_buy(uuid, integer) to authenticated;
create or replace function public.join_lokli_group_buy(p_campaign_id uuid, p_quantity integer default 1)
returns jsonb language sql security invoker set search_path = ''
as $function$ select private.join_lokli_group_buy(p_campaign_id, p_quantity); $function$;
revoke all on function public.join_lokli_group_buy(uuid, integer) from public, anon;
grant execute on function public.join_lokli_group_buy(uuid, integer) to authenticated;
