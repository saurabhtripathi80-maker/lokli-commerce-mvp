-- Retire the original threshold-based Group Buying flow and introduce two independent models:
-- (1) store-to-customer community deals; (2) supplier-to-multiple-retailers procurement deals.
-- Existing legacy rows are preserved for audit; old join RPC execution is revoked.

revoke execute on function public.join_lokli_group_buy(uuid, integer) from public, anon, authenticated;
revoke execute on function private.join_lokli_group_buy(uuid, integer) from public, anon, authenticated;

create or replace function private.is_lokli_org_member(p_org_id uuid, p_org_type text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.organizations o
    join public.organization_memberships m on m.organization_id = o.id
    where o.id = p_org_id
      and o.organization_type = p_org_type
      and o.status = 'active'
      and m.user_id = (select auth.uid())
      and m.status = 'active'
      and m.role in ('owner','admin','manager')
  );
$$;
revoke all on function private.is_lokli_org_member(uuid,text) from public, anon;
grant execute on function private.is_lokli_org_member(uuid,text) to authenticated;

create table public.market_group_buy_campaigns (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete restrict,
  title text not null check (length(btrim(title)) between 3 and 160),
  description text check (description is null or length(description) <= 2000),
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null,
  status text not null default 'draft' check (status in ('draft','scheduled','active','completed','cancelled')),
  created_by uuid not null references auth.users(id) on delete restrict,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index market_group_buy_campaigns_store_status_idx on public.market_group_buy_campaigns(store_id,status,ends_at);
create index market_group_buy_campaigns_expiry_idx on public.market_group_buy_campaigns(status,ends_at);

create table public.market_group_buy_items (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.market_group_buy_campaigns(id) on delete cascade,
  selection_type text not null check (selection_type in ('product','category')),
  sku_id uuid references public.product_skus(id) on delete restrict,
  category_id uuid references public.product_categories(id) on delete restrict,
  discount_percent numeric(5,2) not null check (discount_percent > 0 and discount_percent <= 90),
  max_quantity_per_customer numeric(12,3) not null check (max_quantity_per_customer > 0),
  max_total_quantity numeric(14,3) check (max_total_quantity is null or max_total_quantity > 0),
  created_at timestamptz not null default now(),
  check (
    (selection_type = 'product' and sku_id is not null and category_id is null)
    or (selection_type = 'category' and sku_id is null and category_id is not null)
  )
);
create unique index market_group_buy_item_product_unique on public.market_group_buy_items(campaign_id,sku_id) where sku_id is not null;
create unique index market_group_buy_item_category_unique on public.market_group_buy_items(campaign_id,category_id) where category_id is not null;

create table public.market_group_buy_bookings (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.market_group_buy_campaigns(id) on delete restrict,
  customer_id uuid not null references auth.users(id) on delete restrict,
  status text not null default 'booked' check (status in ('booked','cancelled')),
  booked_at timestamptz not null default now(),
  unique(campaign_id,customer_id)
);
create index market_group_buy_bookings_customer_idx on public.market_group_buy_bookings(customer_id,booked_at desc);

create table public.market_group_buy_booking_items (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.market_group_buy_bookings(id) on delete cascade,
  campaign_item_id uuid not null references public.market_group_buy_items(id) on delete restrict,
  sku_id uuid not null references public.product_skus(id) on delete restrict,
  quantity numeric(12,3) not null check (quantity > 0),
  regular_price_paise bigint not null check (regular_price_paise >= 0),
  deal_price_paise bigint not null check (deal_price_paise >= 0),
  created_at timestamptz not null default now(),
  unique(booking_id,campaign_item_id,sku_id)
);
create index market_group_buy_booking_items_item_idx on public.market_group_buy_booking_items(campaign_item_id);

create table public.supplier_group_buy_campaigns (
  id uuid primary key default gen_random_uuid(),
  supplier_organization_id uuid not null references public.organizations(id) on delete restrict,
  title text not null check (length(btrim(title)) between 3 and 160),
  description text check (description is null or length(description) <= 2000),
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null,
  status text not null default 'draft' check (status in ('draft','scheduled','active','completed','cancelled')),
  created_by uuid not null references auth.users(id) on delete restrict,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index supplier_group_buy_campaigns_org_status_idx on public.supplier_group_buy_campaigns(supplier_organization_id,status,ends_at);
create index supplier_group_buy_campaigns_expiry_idx on public.supplier_group_buy_campaigns(status,ends_at);

create table public.supplier_group_buy_items (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.supplier_group_buy_campaigns(id) on delete cascade,
  sku_id uuid not null references public.product_skus(id) on delete restrict,
  unit_price_paise bigint not null check (unit_price_paise > 0),
  minimum_order_quantity numeric(12,3) not null default 1 check (minimum_order_quantity > 0),
  max_quantity_per_mart numeric(14,3) check (max_quantity_per_mart is null or max_quantity_per_mart > 0),
  created_at timestamptz not null default now(),
  unique(campaign_id,sku_id)
);

create table public.supplier_group_buy_bookings (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.supplier_group_buy_campaigns(id) on delete restrict,
  retailer_organization_id uuid not null references public.organizations(id) on delete restrict,
  booked_by uuid not null references auth.users(id) on delete restrict,
  status text not null default 'booked' check (status in ('booked','cancelled')),
  booked_at timestamptz not null default now(),
  unique(campaign_id,retailer_organization_id)
);
create index supplier_group_buy_bookings_retailer_idx on public.supplier_group_buy_bookings(retailer_organization_id,booked_at desc);

create table public.supplier_group_buy_booking_items (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.supplier_group_buy_bookings(id) on delete cascade,
  campaign_item_id uuid not null references public.supplier_group_buy_items(id) on delete restrict,
  sku_id uuid not null references public.product_skus(id) on delete restrict,
  quantity numeric(12,3) not null check (quantity > 0),
  unit_price_paise bigint not null check (unit_price_paise > 0),
  created_at timestamptz not null default now(),
  unique(booking_id,campaign_item_id)
);

alter table public.market_group_buy_campaigns enable row level security;
alter table public.market_group_buy_items enable row level security;
alter table public.market_group_buy_bookings enable row level security;
alter table public.market_group_buy_booking_items enable row level security;
alter table public.supplier_group_buy_campaigns enable row level security;
alter table public.supplier_group_buy_items enable row level security;
alter table public.supplier_group_buy_bookings enable row level security;
alter table public.supplier_group_buy_booking_items enable row level security;

create policy market_group_buy_campaign_read on public.market_group_buy_campaigns
for select to authenticated
using (
  (status in ('active','scheduled','completed') and starts_at <= now() and ends_at > now())
  or private.has_store_permission(store_id,'offers.manage')
);
create policy market_group_buy_item_read on public.market_group_buy_items
for select to authenticated
using (exists (
  select 1 from public.market_group_buy_campaigns c
  where c.id = campaign_id and (
    (c.status in ('active','scheduled','completed') and c.starts_at <= now() and c.ends_at > now())
    or private.has_store_permission(c.store_id,'offers.manage')
  )
));
create policy market_group_buy_booking_read on public.market_group_buy_bookings
for select to authenticated
using (
  customer_id = (select auth.uid())
  or exists (
    select 1 from public.market_group_buy_campaigns c
    where c.id = campaign_id and private.has_store_permission(c.store_id,'offers.manage')
  )
);
create policy market_group_buy_booking_item_read on public.market_group_buy_booking_items
for select to authenticated
using (exists (
  select 1 from public.market_group_buy_bookings b
  where b.id = booking_id and (
    b.customer_id = (select auth.uid())
    or exists (select 1 from public.market_group_buy_campaigns c where c.id = b.campaign_id and private.has_store_permission(c.store_id,'offers.manage'))
  )
));

create policy supplier_group_buy_campaign_read on public.supplier_group_buy_campaigns
for select to authenticated
using (
  (status in ('active','scheduled','completed') and starts_at <= now() and ends_at > now())
  or private.is_lokli_org_member(supplier_organization_id,'supplier')
);
create policy supplier_group_buy_item_read on public.supplier_group_buy_items
for select to authenticated
using (exists (
  select 1 from public.supplier_group_buy_campaigns c
  where c.id = campaign_id and (
    (c.status in ('active','scheduled','completed') and c.starts_at <= now() and c.ends_at > now())
    or private.is_lokli_org_member(c.supplier_organization_id,'supplier')
  )
));
create policy supplier_group_buy_booking_read on public.supplier_group_buy_bookings
for select to authenticated
using (
  private.is_lokli_org_member(retailer_organization_id,'retailer')
  or exists (
    select 1 from public.supplier_group_buy_campaigns c
    where c.id = campaign_id and private.is_lokli_org_member(c.supplier_organization_id,'supplier')
  )
);
create policy supplier_group_buy_booking_item_read on public.supplier_group_buy_booking_items
for select to authenticated
using (exists (
  select 1 from public.supplier_group_buy_bookings b
  where b.id = booking_id and (
    private.is_lokli_org_member(b.retailer_organization_id,'retailer')
    or exists (select 1 from public.supplier_group_buy_campaigns c where c.id = b.campaign_id and private.is_lokli_org_member(c.supplier_organization_id,'supplier'))
  )
));

grant select on public.market_group_buy_campaigns, public.market_group_buy_items, public.market_group_buy_bookings, public.market_group_buy_booking_items,
  public.supplier_group_buy_campaigns, public.supplier_group_buy_items, public.supplier_group_buy_bookings, public.supplier_group_buy_booking_items to authenticated;
revoke insert, update, delete on public.market_group_buy_campaigns, public.market_group_buy_items, public.market_group_buy_bookings, public.market_group_buy_booking_items,
  public.supplier_group_buy_campaigns, public.supplier_group_buy_items, public.supplier_group_buy_bookings, public.supplier_group_buy_booking_items from anon, authenticated;

create or replace function private.create_lokli_market_group_buy_campaign(
  p_store_id uuid, p_title text, p_description text, p_starts_at timestamptz, p_ends_at timestamptz, p_items jsonb
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare v_campaign_id uuid; v_item jsonb; v_sku uuid; v_category uuid; v_type text;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if not private.has_store_permission(p_store_id,'offers.manage') then raise exception 'Store offer permission required' using errcode='42501'; end if;
  if p_ends_at <= coalesce(p_starts_at,now()) or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items)=0 then
    raise exception 'Valid campaign dates and at least one product/category are required' using errcode='22023';
  end if;
  insert into public.market_group_buy_campaigns(store_id,title,description,starts_at,ends_at,status,created_by)
  values(p_store_id,btrim(p_title),nullif(btrim(p_description),''),coalesce(p_starts_at,now()),p_ends_at,
    case when coalesce(p_starts_at,now()) <= now() then 'active' else 'scheduled' end,auth.uid())
  returning id into v_campaign_id;
  for v_item in select value from jsonb_array_elements(p_items) loop
    v_type := v_item->>'selection_type';
    v_sku := nullif(v_item->>'sku_id','')::uuid;
    v_category := nullif(v_item->>'category_id','')::uuid;
    if v_type='product' then
      if v_sku is null or v_category is not null or not exists (
        select 1 from public.store_product_offers o join public.product_skus s on s.id=o.sku_id
        where o.store_id=p_store_id and o.sku_id=v_sku and o.status='published' and o.available_for_sale and s.status='active'
      ) then raise exception 'Product must be an active published offer in this store'; end if;
    elsif v_type='category' then
      if v_category is null or v_sku is not null or not exists (select 1 from public.product_categories c where c.id=v_category and c.is_active) then
        raise exception 'Select a valid active product category'; end if;
    else raise exception 'Selection type must be product or category'; end if;
    insert into public.market_group_buy_items(campaign_id,selection_type,sku_id,category_id,discount_percent,max_quantity_per_customer,max_total_quantity)
    values(v_campaign_id,v_type,v_sku,v_category,(v_item->>'discount_percent')::numeric,
      (v_item->>'max_quantity_per_customer')::numeric,nullif(v_item->>'max_total_quantity','')::numeric);
  end loop;
  return v_campaign_id;
end;
$$;

create or replace function private.book_lokli_market_group_buy(p_campaign_id uuid,p_items jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_campaign public.market_group_buy_campaigns%rowtype;
  v_line jsonb; v_item public.market_group_buy_items%rowtype; v_sku uuid;
  v_qty numeric(12,3); v_existing numeric(12,3); v_total numeric(14,3);
  v_regular bigint; v_deal bigint; v_booking_id uuid; v_count integer := 0;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items)=0 then raise exception 'Choose at least one product' using errcode='22023'; end if;
  select * into v_campaign from public.market_group_buy_campaigns where id=p_campaign_id for update;
  if not found or v_campaign.status not in ('active','scheduled') or v_campaign.starts_at>now() or v_campaign.ends_at<=now() then
    raise exception 'This group deal is not open for booking' using errcode='22023';
  end if;
  insert into public.market_group_buy_bookings(campaign_id,customer_id)
  values(p_campaign_id,auth.uid()) on conflict(campaign_id,customer_id) do nothing;
  select id into v_booking_id from public.market_group_buy_bookings where campaign_id=p_campaign_id and customer_id=auth.uid() and status='booked' for update;
  if v_booking_id is null then raise exception 'Booking is not active'; end if;
  for v_line in select value from jsonb_array_elements(p_items) loop
    select * into v_item from public.market_group_buy_items where id=(v_line->>'campaign_item_id')::uuid and campaign_id=p_campaign_id for update;
    if not found then raise exception 'Campaign item not found'; end if;
    v_sku := (v_line->>'sku_id')::uuid; v_qty := (v_line->>'quantity')::numeric;
    if v_qty is null or v_qty<=0 then raise exception 'Quantity must be positive'; end if;
    if v_item.selection_type='product' and v_item.sku_id<>v_sku then raise exception 'Selected SKU does not match this deal'; end if;
    if v_item.selection_type='category' and not exists(select 1 from public.product_skus s join public.products p on p.id=s.product_id where s.id=v_sku and p.category_id=v_item.category_id and s.status='active' and p.status='active') then
      raise exception 'Selected product is outside this campaign category'; end if;
    select selling_price_paise into v_regular from public.store_product_offers
      where store_id=v_campaign.store_id and sku_id=v_sku and status='published' and available_for_sale;
    if v_regular is null then raise exception 'This product is no longer offered by the store'; end if;
    v_deal := round(v_regular * (1 - v_item.discount_percent/100.0))::bigint;
    select coalesce(quantity,0) into v_existing from public.market_group_buy_booking_items
      where booking_id=v_booking_id and campaign_item_id=v_item.id and sku_id=v_sku;
    if v_existing+v_qty > v_item.max_quantity_per_customer then raise exception 'Per-customer quantity limit exceeded'; end if;
    if v_item.max_total_quantity is not null then
      select coalesce(sum(bi.quantity),0) into v_total from public.market_group_buy_booking_items bi
        join public.market_group_buy_bookings b on b.id=bi.booking_id
        where bi.campaign_item_id=v_item.id and b.status='booked';
      if v_total+v_qty > v_item.max_total_quantity then raise exception 'This deal quantity is fully booked'; end if;
    end if;
    insert into public.market_group_buy_booking_items(booking_id,campaign_item_id,sku_id,quantity,regular_price_paise,deal_price_paise)
    values(v_booking_id,v_item.id,v_sku,v_qty,v_regular,v_deal)
    on conflict(booking_id,campaign_item_id,sku_id) do update set quantity=public.market_group_buy_booking_items.quantity+excluded.quantity;
    v_count := v_count+1;
  end loop;
  return jsonb_build_object('booking_id',v_booking_id,'campaign_id',p_campaign_id,'lines_added',v_count,'status','booked','payment_required',false);
end;
$$;

create or replace function private.create_lokli_supplier_group_buy_campaign(
  p_supplier_organization_id uuid,p_title text,p_description text,p_starts_at timestamptz,p_ends_at timestamptz,p_items jsonb
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare v_campaign_id uuid; v_item jsonb; v_sku uuid;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if not private.is_lokli_org_member(p_supplier_organization_id,'supplier') then raise exception 'Active supplier organization membership required' using errcode='42501'; end if;
  if p_ends_at<=coalesce(p_starts_at,now()) or jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)=0 then raise exception 'Valid campaign dates and at least one SKU are required'; end if;
  insert into public.supplier_group_buy_campaigns(supplier_organization_id,title,description,starts_at,ends_at,status,created_by)
  values(p_supplier_organization_id,btrim(p_title),nullif(btrim(p_description),''),coalesce(p_starts_at,now()),p_ends_at,
    case when coalesce(p_starts_at,now())<=now() then 'active' else 'scheduled' end,auth.uid()) returning id into v_campaign_id;
  for v_item in select value from jsonb_array_elements(p_items) loop
    v_sku := (v_item->>'sku_id')::uuid;
    if not exists(select 1 from public.product_skus s join public.products p on p.id=s.product_id where s.id=v_sku and s.status='active' and p.status='active') then
      raise exception 'Supplier campaign SKU must be active in Lokli catalogue'; end if;
    insert into public.supplier_group_buy_items(campaign_id,sku_id,unit_price_paise,minimum_order_quantity,max_quantity_per_mart)
    values(v_campaign_id,v_sku,(v_item->>'unit_price_paise')::bigint,coalesce((v_item->>'minimum_order_quantity')::numeric,1),nullif(v_item->>'max_quantity_per_mart','')::numeric);
  end loop;
  return v_campaign_id;
end;
$$;

create or replace function private.book_lokli_supplier_group_buy(p_campaign_id uuid,p_items jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_campaign public.supplier_group_buy_campaigns%rowtype; v_retailer_org uuid;
  v_line jsonb; v_item public.supplier_group_buy_items%rowtype; v_qty numeric(12,3);
  v_existing numeric(12,3); v_booking_id uuid; v_count integer:=0;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
  select organization_id into v_retailer_org from public.organization_memberships m
    join public.organizations o on o.id=m.organization_id
    where m.user_id=auth.uid() and m.status='active' and m.role in ('owner','admin','manager')
      and o.organization_type='retailer' and o.status='active'
    order by m.created_at limit 1;
  if v_retailer_org is null then raise exception 'Active retailer organization membership required' using errcode='42501'; end if;
  if jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)=0 then raise exception 'Choose at least one supplier product'; end if;
  select * into v_campaign from public.supplier_group_buy_campaigns where id=p_campaign_id for update;
  if not found or v_campaign.status not in ('active','scheduled') or v_campaign.starts_at>now() or v_campaign.ends_at<=now() then
    raise exception 'Supplier buying offer is not open'; end if;
  insert into public.supplier_group_buy_bookings(campaign_id,retailer_organization_id,booked_by)
    values(p_campaign_id,v_retailer_org,auth.uid()) on conflict(campaign_id,retailer_organization_id) do nothing;
  select id into v_booking_id from public.supplier_group_buy_bookings
    where campaign_id=p_campaign_id and retailer_organization_id=v_retailer_org and status='booked' for update;
  if v_booking_id is null then raise exception 'Booking is not active'; end if;
  for v_line in select value from jsonb_array_elements(p_items) loop
    select * into v_item from public.supplier_group_buy_items where id=(v_line->>'campaign_item_id')::uuid and campaign_id=p_campaign_id for update;
    if not found then raise exception 'Supplier campaign item not found'; end if;
    v_qty := (v_line->>'quantity')::numeric;
    if v_qty<=0 then raise exception 'Quantity must be positive'; end if;
    select coalesce(quantity,0) into v_existing from public.supplier_group_buy_booking_items
      where booking_id=v_booking_id and campaign_item_id=v_item.id;
    if v_existing+v_qty < v_item.minimum_order_quantity then raise exception 'Minimum order quantity for this SKU is not met'; end if;
    if v_item.max_quantity_per_mart is not null and v_existing+v_qty>v_item.max_quantity_per_mart then raise exception 'Per-mart quantity limit exceeded'; end if;
    insert into public.supplier_group_buy_booking_items(booking_id,campaign_item_id,sku_id,quantity,unit_price_paise)
      values(v_booking_id,v_item.id,v_item.sku_id,v_qty,v_item.unit_price_paise)
      on conflict(booking_id,campaign_item_id) do update set quantity=public.supplier_group_buy_booking_items.quantity+excluded.quantity;
    v_count:=v_count+1;
  end loop;
  return jsonb_build_object('booking_id',v_booking_id,'campaign_id',p_campaign_id,'retailer_organization_id',v_retailer_org,'lines_added',v_count,'status','booked');
end;
$$;

create or replace function private.close_expired_lokli_group_buy_campaigns()
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare v_market integer; v_supplier integer;
begin
  update public.market_group_buy_campaigns set status='active',updated_at=now()
    where status='scheduled' and starts_at<=now() and ends_at>now();
  update public.supplier_group_buy_campaigns set status='active',updated_at=now()
    where status='scheduled' and starts_at<=now() and ends_at>now();
  update public.market_group_buy_campaigns set status='completed',completed_at=now(),updated_at=now()
    where status in ('active','scheduled') and ends_at<=now();
  get diagnostics v_market = row_count;
  update public.supplier_group_buy_campaigns set status='completed',completed_at=now(),updated_at=now()
    where status in ('active','scheduled') and ends_at<=now();
  get diagnostics v_supplier = row_count;
  return jsonb_build_object('market_campaigns_closed',v_market,'supplier_campaigns_closed',v_supplier);
end;
$$;
revoke all on function private.close_expired_lokli_group_buy_campaigns() from public, anon, authenticated;

create or replace function public.create_lokli_market_group_buy_campaign(uuid,text,text,timestamptz,timestamptz,jsonb)
returns uuid language sql security invoker set search_path = '' as $$
  select private.create_lokli_market_group_buy_campaign($1,$2,$3,$4,$5,$6);
$$;
create or replace function public.book_lokli_market_group_buy(uuid,jsonb)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.book_lokli_market_group_buy($1,$2);
$$;
create or replace function public.create_lokli_supplier_group_buy_campaign(uuid,text,text,timestamptz,timestamptz,jsonb)
returns uuid language sql security invoker set search_path = '' as $$
  select private.create_lokli_supplier_group_buy_campaign($1,$2,$3,$4,$5,$6);
$$;
create or replace function public.book_lokli_supplier_group_buy(uuid,jsonb)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.book_lokli_supplier_group_buy($1,$2);
$$;

revoke all on function private.create_lokli_market_group_buy_campaign(uuid,text,text,timestamptz,timestamptz,jsonb) from public,anon;
revoke all on function private.book_lokli_market_group_buy(uuid,jsonb) from public,anon;
revoke all on function private.create_lokli_supplier_group_buy_campaign(uuid,text,text,timestamptz,timestamptz,jsonb) from public,anon;
revoke all on function private.book_lokli_supplier_group_buy(uuid,jsonb) from public,anon;
grant execute on function private.create_lokli_market_group_buy_campaign(uuid,text,text,timestamptz,timestamptz,jsonb) to authenticated;
grant execute on function private.book_lokli_market_group_buy(uuid,jsonb) to authenticated;
grant execute on function private.create_lokli_supplier_group_buy_campaign(uuid,text,text,timestamptz,timestamptz,jsonb) to authenticated;
grant execute on function private.book_lokli_supplier_group_buy(uuid,jsonb) to authenticated;
revoke all on function public.create_lokli_market_group_buy_campaign(uuid,text,text,timestamptz,timestamptz,jsonb) from public,anon;
revoke all on function public.book_lokli_market_group_buy(uuid,jsonb) from public,anon;
revoke all on function public.create_lokli_supplier_group_buy_campaign(uuid,text,text,timestamptz,timestamptz,jsonb) from public,anon;
revoke all on function public.book_lokli_supplier_group_buy(uuid,jsonb) from public,anon;
grant execute on function public.create_lokli_market_group_buy_campaign(uuid,text,text,timestamptz,timestamptz,jsonb) to authenticated;
grant execute on function public.book_lokli_market_group_buy(uuid,jsonb) to authenticated;
grant execute on function public.create_lokli_supplier_group_buy_campaign(uuid,text,text,timestamptz,timestamptz,jsonb) to authenticated;
grant execute on function public.book_lokli_supplier_group_buy(uuid,jsonb) to authenticated;

-- Enable Supabase Cron and close campaigns on the database clock every minute.
create extension if not exists pg_cron with schema pg_catalog;
grant usage on schema cron to postgres;
grant all privileges on all tables in schema cron to postgres;
select cron.schedule('lokli-group-buy-expiry','* * * * *','select private.close_expired_lokli_group_buy_campaigns();');
