-- Lokli POS/Billing foundation
-- All amounts are integer paise; quantities support up to 3 decimal places.
-- Writes are RPC-only. A sale, its payments, and stock ledger movements commit atomically.

create table if not exists public.pos_sales (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null,
  organization_id uuid not null,
  cashier_id uuid not null references auth.users(id) on delete restrict,
  request_id uuid not null,
  request_fingerprint text not null,
  sale_number text not null unique,
  status text not null default 'completed' check (status in ('completed','voided')),
  item_subtotal_paise bigint not null check (item_subtotal_paise >= 0),
  discount_total_paise bigint not null default 0 check (discount_total_paise >= 0),
  tax_total_paise bigint not null default 0 check (tax_total_paise >= 0),
  grand_total_paise bigint not null check (grand_total_paise >= 0),
  customer_note text check (customer_note is null or length(btrim(customer_note)) <= 500),
  created_at timestamptz not null default now(),
  constraint pos_sales_store_org_fk foreign key (store_id, organization_id)
    references public.stores(id, organization_id) on delete restrict,
  constraint pos_sales_id_store_unique unique (id, store_id),
  constraint pos_sales_store_request_unique unique (store_id, request_id),
  constraint pos_sales_totals_check check (
    discount_total_paise <= item_subtotal_paise
    and grand_total_paise = item_subtotal_paise - discount_total_paise
  )
);

create table if not exists public.pos_sale_items (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null,
  store_id uuid not null,
  sku_id uuid not null references public.product_skus(id) on delete restrict,
  product_title_snapshot text not null,
  brand_name_snapshot text,
  sku_code_snapshot text not null,
  barcode_snapshot text,
  pack_size_snapshot text,
  quantity_unit_snapshot text not null,
  quantity numeric(14,3) not null check (quantity > 0),
  unit_price_paise bigint not null check (unit_price_paise >= 0),
  gross_line_paise bigint not null check (gross_line_paise >= 0),
  discount_paise bigint not null default 0 check (discount_paise >= 0),
  gst_rate_snapshot numeric(5,2) not null check (gst_rate_snapshot >= 0 and gst_rate_snapshot <= 100),
  tax_paise bigint not null default 0 check (tax_paise >= 0),
  line_total_paise bigint not null check (line_total_paise >= 0),
  created_at timestamptz not null default now(),
  constraint pos_sale_items_sale_store_fk foreign key (sale_id, store_id)
    references public.pos_sales(id, store_id) on delete restrict,
  constraint pos_sale_items_discount_check check (
    discount_paise <= gross_line_paise
    and line_total_paise = gross_line_paise - discount_paise
    and tax_paise <= line_total_paise
  )
);

create table if not exists public.pos_payments (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null,
  store_id uuid not null,
  payment_method text not null check (payment_method in ('cash','upi','card','other')),
  amount_paise bigint not null check (amount_paise > 0),
  reference_note text check (reference_note is null or length(btrim(reference_note)) <= 100),
  received_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  constraint pos_payments_sale_store_fk foreign key (sale_id, store_id)
    references public.pos_sales(id, store_id) on delete restrict
);

create index if not exists pos_sales_store_created_idx
  on public.pos_sales(store_id, created_at desc);
create index if not exists pos_sale_items_sale_idx
  on public.pos_sale_items(sale_id);
create index if not exists pos_payments_sale_idx
  on public.pos_payments(sale_id);

alter table public.pos_sales enable row level security;
alter table public.pos_sale_items enable row level security;
alter table public.pos_payments enable row level security;

drop policy if exists pos_sales_store_read on public.pos_sales;
create policy pos_sales_store_read on public.pos_sales
  for select to authenticated
  using (private.has_store_permission(store_id, 'pos.sell'));

drop policy if exists pos_sale_items_store_read on public.pos_sale_items;
create policy pos_sale_items_store_read on public.pos_sale_items
  for select to authenticated
  using (private.has_store_permission(store_id, 'pos.sell'));

drop policy if exists pos_payments_store_read on public.pos_payments;
create policy pos_payments_store_read on public.pos_payments
  for select to authenticated
  using (private.has_store_permission(store_id, 'pos.sell'));

revoke all on public.pos_sales from anon, authenticated;
revoke all on public.pos_sale_items from anon, authenticated;
revoke all on public.pos_payments from anon, authenticated;
grant select on public.pos_sales, public.pos_sale_items, public.pos_payments to authenticated;

create or replace function public.create_lokli_pos_sale(
  p_store_id uuid,
  p_request_id uuid,
  p_items jsonb,
  p_payments jsonb,
  p_customer_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := (select auth.uid());
  v_org_id uuid;
  v_sale_id uuid;
  v_sale_number text;
  v_existing public.pos_sales%rowtype;
  v_fingerprint text;
  v_line jsonb;
  v_payment jsonb;
  v_sku_id uuid;
  v_quantity numeric(14,3);
  v_discount bigint;
  v_payment_total bigint := 0;
  v_subtotal bigint := 0;
  v_discount_total bigint := 0;
  v_tax_total bigint := 0;
  v_grand_total bigint := 0;
  v_gross bigint;
  v_tax bigint;
  v_net bigint;
  v_price bigint;
  v_gst numeric(5,2);
  v_unit text;
  v_product record;
  v_inventory record;
  v_line_count integer;
  v_payment_count integer;
  v_sale_items jsonb := '[]'::jsonb;
  v_payments jsonb := '[]'::jsonb;
  v_method text;
  v_amount bigint;
  v_reference text;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_store_id is null or p_request_id is null then
    raise exception 'Store and request id are required' using errcode = '22023';
  end if;
  if not private.has_store_permission(p_store_id, 'pos.sell') then
    raise exception 'POS permission required for this store' using errcode = '42501';
  end if;
  if p_items is null or pg_catalog.jsonb_typeof(p_items) <> 'array'
     or pg_catalog.jsonb_array_length(p_items) < 1
     or pg_catalog.jsonb_array_length(p_items) > 100 then
    raise exception 'Provide between 1 and 100 sale items' using errcode = '22023';
  end if;
  if p_payments is null or pg_catalog.jsonb_typeof(p_payments) <> 'array'
     or pg_catalog.jsonb_array_length(p_payments) > 10 then
    raise exception 'Payments must be an array with at most 10 entries' using errcode = '22023';
  end if;
  if p_customer_note is not null and length(btrim(p_customer_note)) > 500 then
    raise exception 'Customer note must be 500 characters or fewer' using errcode = '22023';
  end if;

  v_fingerprint := pg_catalog.md5(p_items::text || '|' || p_payments::text || '|' || coalesce(p_customer_note, ''));

  -- Serialize duplicate client retries before touching inventory.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_store_id::text || ':' || p_request_id::text, 0)
  );

  select * into v_existing
  from public.pos_sales
  where store_id = p_store_id and request_id = p_request_id;

  if found then
    if v_existing.cashier_id <> v_user_id or v_existing.request_fingerprint <> v_fingerprint then
      raise exception 'Request id has already been used for a different sale' using errcode = '23505';
    end if;
    return pg_catalog.jsonb_build_object(
      'sale_id', v_existing.id,
      'sale_number', v_existing.sale_number,
      'status', v_existing.status,
      'item_subtotal_paise', v_existing.item_subtotal_paise,
      'discount_total_paise', v_existing.discount_total_paise,
      'tax_total_paise', v_existing.tax_total_paise,
      'grand_total_paise', v_existing.grand_total_paise,
      'idempotent_replay', true
    );
  end if;

  select s.organization_id into v_org_id
  from public.stores s
  join public.organizations o on o.id = s.organization_id
  where s.id = p_store_id
    and s.status = 'active'
    and o.status = 'active'
    and o.organization_type = 'retailer'
  for share of s, o;

  if v_org_id is null then
    raise exception 'Active retailer store not found' using errcode = 'P0002';
  end if;

  v_line_count := pg_catalog.jsonb_array_length(p_items);
  if (
    select count(distinct (e.value->>'sku_id'))
    from pg_catalog.jsonb_array_elements(p_items) as e(value)
  ) <> v_line_count then
    raise exception 'Each SKU can appear only once in a bill' using errcode = '22023';
  end if;

  -- Lock inventory rows in deterministic SKU order to prevent overselling and reduce deadlocks.
  for v_line in
    select e.value
    from pg_catalog.jsonb_array_elements(p_items) as e(value)
    order by (e.value->>'sku_id')
  loop
    v_sku_id := (v_line->>'sku_id')::uuid;
    v_quantity := (v_line->>'quantity')::numeric;
    if v_sku_id is null or v_quantity is null or v_quantity <= 0
       or v_quantity <> pg_catalog.round(v_quantity, 3) then
      raise exception 'Each item needs a valid SKU and positive quantity up to 3 decimals' using errcode = '22023';
    end if;

    select
      o.selling_price_paise,
      sku.gst_rate,
      sku.quantity_unit,
      sku.sku_code,
      sku.barcode,
      sku.pack_size_label,
      p.title,
      p.brand_name
    into v_product
    from public.store_product_offers o
    join public.product_skus sku on sku.id = o.sku_id
    join public.products p on p.id = sku.product_id
    join public.retailer_assortments ra
      on ra.retailer_organization_id = v_org_id and ra.sku_id = sku.id
    where o.store_id = p_store_id
      and o.sku_id = v_sku_id
      and o.available_for_sale = true
      and o.status in ('published','draft')
      and sku.status = 'active'
      and p.status = 'active'
      and ra.status in ('selected','active')
    for share of o, sku, p, ra;

    if not found then
      raise exception 'SKU % is not active in this store catalogue' , v_sku_id using errcode = 'P0002';
    end if;

    if v_product.quantity_unit in ('piece','pack','dozen')
       and v_quantity <> pg_catalog.trunc(v_quantity) then
      raise exception 'This SKU must be sold in whole units' using errcode = '22023';
    end if;

    select i.on_hand_quantity, i.reserved_quantity
    into v_inventory
    from public.store_inventory i
    where i.store_id = p_store_id and i.sku_id = v_sku_id
    for update;

    if not found then
      raise exception 'Stock is not initialized for SKU %', v_sku_id using errcode = 'P0002';
    end if;
    if v_inventory.on_hand_quantity - v_inventory.reserved_quantity < v_quantity then
      raise exception 'Insufficient available stock for SKU %', v_sku_id using errcode = '23514';
    end if;

    v_price := v_product.selling_price_paise;
    v_gst := v_product.gst_rate;
    v_gross := pg_catalog.round(v_price * v_quantity)::bigint;
    v_discount := coalesce((v_line->>'discount_paise')::bigint, 0);
    if v_discount < 0 or v_discount > v_gross then
      raise exception 'Item discount must be between zero and the line gross amount' using errcode = '22023';
    end if;
    v_net := v_gross - v_discount;
    v_tax := case when v_gst > 0
      then pg_catalog.round(v_net - (v_net / (1 + v_gst / 100)))::bigint
      else 0 end;

    v_subtotal := v_subtotal + v_gross;
    v_discount_total := v_discount_total + v_discount;
    v_tax_total := v_tax_total + v_tax;
    v_grand_total := v_grand_total + v_net;

    v_sale_items := v_sale_items || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
      'sku_id', v_sku_id,
      'quantity', v_quantity,
      'unit_price_paise', v_price,
      'gross_line_paise', v_gross,
      'discount_paise', v_discount,
      'gst_rate', v_gst,
      'tax_paise', v_tax,
      'line_total_paise', v_net,
      'product_title', v_product.title,
      'brand_name', v_product.brand_name,
      'sku_code', v_product.sku_code,
      'barcode', v_product.barcode,
      'pack_size_label', v_product.pack_size_label,
      'quantity_unit', v_product.quantity_unit
    ));
  end loop;

  v_payment_count := pg_catalog.jsonb_array_length(p_payments);
  for v_payment in
    select e.value from pg_catalog.jsonb_array_elements(p_payments) as e(value)
  loop
    v_method := lower(btrim(v_payment->>'method'));
    if v_method not in ('cash','upi','card','other') then
      raise exception 'Unsupported payment method' using errcode = '22023';
    end if;
    v_amount := (v_payment->>'amount_paise')::bigint;
    if v_amount is null or v_amount <= 0 then
      raise exception 'Payment amount must be positive integer paise' using errcode = '22023';
    end if;
    v_reference := nullif(btrim(v_payment->>'reference_note'), '');
    if v_reference is not null and length(v_reference) > 100 then
      raise exception 'Payment reference must be 100 characters or fewer' using errcode = '22023';
    end if;
    v_payment_total := v_payment_total + v_amount;
    v_payments := v_payments || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
      'method', v_method, 'amount_paise', v_amount, 'reference_note', v_reference
    ));
  end loop;

  if v_grand_total = 0 then
    if v_payment_total <> 0 then
      raise exception 'A zero-total bill cannot have payment entries' using errcode = '22023';
    end if;
  elsif v_payment_count = 0 or v_payment_total <> v_grand_total then
    raise exception 'Payment total must exactly match the bill total; use split payments if needed' using errcode = '23514';
  end if;

  v_sale_number := 'LKPOS' || pg_catalog.to_char(pg_catalog.now(), 'YYMMDD') ||
    pg_catalog.upper(pg_catalog.substr(pg_catalog.replace(pg_catalog.gen_random_uuid()::text, '-', ''), 1, 8));

  insert into public.pos_sales (
    store_id, organization_id, cashier_id, request_id, request_fingerprint,
    sale_number, item_subtotal_paise, discount_total_paise, tax_total_paise,
    grand_total_paise, customer_note
  ) values (
    p_store_id, v_org_id, v_user_id, p_request_id, v_fingerprint,
    v_sale_number, v_subtotal, v_discount_total, v_tax_total,
    v_grand_total, nullif(btrim(p_customer_note), '')
  ) returning id into v_sale_id;

  for v_line in select e.value from pg_catalog.jsonb_array_elements(v_sale_items) as e(value)
  loop
    insert into public.pos_sale_items (
      sale_id, store_id, sku_id, product_title_snapshot, brand_name_snapshot,
      sku_code_snapshot, barcode_snapshot, pack_size_snapshot, quantity_unit_snapshot,
      quantity, unit_price_paise, gross_line_paise, discount_paise,
      gst_rate_snapshot, tax_paise, line_total_paise
    ) values (
      v_sale_id, p_store_id, (v_line->>'sku_id')::uuid,
      v_line->>'product_title', v_line->>'brand_name', v_line->>'sku_code',
      v_line->>'barcode', v_line->>'pack_size_label', v_line->>'quantity_unit',
      (v_line->>'quantity')::numeric, (v_line->>'unit_price_paise')::bigint,
      (v_line->>'gross_line_paise')::bigint, (v_line->>'discount_paise')::bigint,
      (v_line->>'gst_rate')::numeric, (v_line->>'tax_paise')::bigint,
      (v_line->>'line_total_paise')::bigint
    );

    update public.store_inventory
    set on_hand_quantity = on_hand_quantity - (v_line->>'quantity')::numeric,
        updated_at = pg_catalog.now()
    where store_id = p_store_id and sku_id = (v_line->>'sku_id')::uuid;

    insert into public.inventory_movements (
      store_id, sku_id, movement_type, quantity, on_hand_delta, reserved_delta,
      reference_type, reference_id, note, created_by
    ) values (
      p_store_id, (v_line->>'sku_id')::uuid, 'sale',
      (v_line->>'quantity')::numeric, -((v_line->>'quantity')::numeric), 0,
      'pos_sale', v_sale_id, 'POS sale ' || v_sale_number, v_user_id
    );
  end loop;

  for v_payment in select e.value from pg_catalog.jsonb_array_elements(v_payments) as e(value)
  loop
    insert into public.pos_payments (
      sale_id, store_id, payment_method, amount_paise, reference_note, received_by
    ) values (
      v_sale_id, p_store_id, v_payment->>'method',
      (v_payment->>'amount_paise')::bigint, v_payment->>'reference_note', v_user_id
    );
  end loop;

  return pg_catalog.jsonb_build_object(
    'sale_id', v_sale_id,
    'sale_number', v_sale_number,
    'status', 'completed',
    'item_subtotal_paise', v_subtotal,
    'discount_total_paise', v_discount_total,
    'tax_total_paise', v_tax_total,
    'grand_total_paise', v_grand_total,
    'idempotent_replay', false
  );
end;
$function$;

revoke all on function public.create_lokli_pos_sale(uuid, uuid, jsonb, jsonb, text) from public, anon;
grant execute on function public.create_lokli_pos_sale(uuid, uuid, jsonb, jsonb, text) to authenticated;

comment on table public.pos_sales is 'Immutable completed POS sale headers. Writes only through create_lokli_pos_sale.';
comment on table public.pos_sale_items is 'Immutable POS line snapshots with server-priced SKU and GST values.';
comment on table public.pos_payments is 'POS payment tender records only; no card credentials or gateway secrets are stored.';
comment on function public.create_lokli_pos_sale(uuid, uuid, jsonb, jsonb, text) is 'Atomic POS sale: validates cashier permission and store pricing, locks stock, writes bill/payment/ledger, and supports idempotent retries.';
