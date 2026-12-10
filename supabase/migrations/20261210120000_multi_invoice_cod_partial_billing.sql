begin;

-- Multiple POS invoices may belong to one COD store order.
drop index if exists public.pos_sales_one_sale_per_store_order;

-- Keep order-level billing totals cumulative across invoices.
create or replace function private.sync_online_order_billed_total()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_checkout_group_id uuid;
begin
  if new.source_store_order_id is not null then
    update public.store_orders so
    set billed_total_paise = (
          select coalesce(sum(ps.grand_total_paise), 0)::bigint
          from public.pos_sales ps
          where ps.source_store_order_id = new.source_store_order_id
            and ps.store_id = new.store_id
            and ps.status = 'completed'
        ),
        billing_status = case
          when exists (
            select 1 from public.store_order_items oi
            where oi.store_order_id = new.source_store_order_id
              and oi.store_id = new.store_id
              and oi.accepted_quantity > oi.billed_quantity
          ) then 'partially_billed'
          else 'billed'
        end,
        updated_at = pg_catalog.now()
    where so.id = new.source_store_order_id
      and so.store_id = new.store_id
    returning so.checkout_group_id into v_checkout_group_id;

    if v_checkout_group_id is not null then
      update public.checkout_groups cg
      set payment_status = case
        when exists(select 1 from public.store_orders so where so.checkout_group_id = v_checkout_group_id and so.payment_status = 'cod_due') then 'cod_due'
        when exists(select 1 from public.store_orders so where so.checkout_group_id = v_checkout_group_id and so.payment_status in ('pending','authorized','failed')) then 'pending'
        when not exists(select 1 from public.store_orders so where so.checkout_group_id = v_checkout_group_id and so.payment_status <> 'refunded') then 'refunded'
        when exists(select 1 from public.store_orders so where so.checkout_group_id = v_checkout_group_id and so.payment_status in ('partially_refunded','refunded')) then 'partially_refunded'
        else 'paid'
      end
      where cg.id = v_checkout_group_id;
    end if;
  end if;
  return new;
end;
$function$;

-- The legacy full-invoice RPC remains available. This guard permits subsequent
-- COD invoices while preventing invoice totals from exceeding the order total.
create or replace function private.guard_online_order_pos_sale()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_order public.store_orders%rowtype;
  v_prior_invoice_total bigint;
begin
  if new.source_store_order_id is null then return new; end if;

  select * into v_order
  from public.store_orders so
  where so.id = new.source_store_order_id
    and so.store_id = new.store_id
  for update;

  if not found then
    raise exception 'Linked online order does not belong to this store' using errcode = '23503';
  end if;

  select coalesce(sum(ps.grand_total_paise), 0)::bigint
  into v_prior_invoice_total
  from public.pos_sales ps
  where ps.source_store_order_id = v_order.id
    and ps.store_id = v_order.store_id
    and ps.status = 'completed';

  if v_order.payment_status = 'authorized' then
    raise exception 'Online payment is only authorized, not captured. Complete payment capture before POS billing.'
      using errcode = '23514';
  elsif v_order.payment_status = 'paid' then
    if v_prior_invoice_total > 0 or new.grand_total_paise <> v_order.grand_total_paise then
      raise exception 'Prepaid orders require one final invoice matching the captured order total.'
        using errcode = '23514';
    end if;
  elsif v_order.payment_status = 'cod_due' then
    if v_prior_invoice_total + new.grand_total_paise > v_order.grand_total_paise then
      raise exception 'Cumulative COD invoices cannot exceed the order total.'
        using errcode = '23514';
    end if;
  elsif v_prior_invoice_total > 0 then
    raise exception 'Additional invoices are currently supported only for COD orders.'
      using errcode = '23514';
  end if;

  return new;
end;
$function$;

-- COD-only partial invoice RPC. Payment collection remains a separate delivery
-- reconciliation step after every accepted quantity has been billed.
create or replace function private.create_lokli_order_pos_partial_sale(
  p_store_order_id uuid,
  p_request_id uuid,
  p_items jsonb,
  p_customer_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := (select auth.uid());
  v_order public.store_orders%rowtype;
  v_existing public.pos_sales%rowtype;
  v_sale_id uuid;
  v_sale_number text;
  v_fingerprint text;
  v_item record;
  v_inventory public.store_inventory%rowtype;
  v_requested numeric;
  v_gross bigint;
  v_discount bigint;
  v_net bigint;
  v_tax bigint;
  v_expected_gross bigint;
  v_expected_discount bigint;
  v_expected_tax bigint;
  v_prior_gross bigint;
  v_prior_discount bigint;
  v_prior_tax bigint;
  v_subtotal bigint := 0;
  v_discount_total bigint := 0;
  v_tax_total bigint := 0;
  v_delivery_fee bigint := 0;
  v_grand_total bigint;
  v_sale_items jsonb := '[]'::jsonb;
  v_item_count integer;
  v_distinct_count integer;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_store_order_id is null or p_request_id is null then
    raise exception 'Store order and request id are required' using errcode = '22023';
  end if;
  if p_items is null or pg_catalog.jsonb_typeof(p_items) <> 'array'
     or pg_catalog.jsonb_array_length(p_items) = 0
     or pg_catalog.jsonb_array_length(p_items) > 100 then
    raise exception 'Select between 1 and 100 order item quantities' using errcode = '22023';
  end if;
  if p_customer_note is not null and length(btrim(p_customer_note)) > 500 then
    raise exception 'Customer note must be 500 characters or fewer' using errcode = '22023';
  end if;

  select count(*)::integer, count(distinct x.store_order_item_id)::integer
  into v_item_count, v_distinct_count
  from pg_catalog.jsonb_to_recordset(p_items) as x(store_order_item_id uuid, quantity numeric);

  if v_item_count = 0 or v_item_count <> v_distinct_count
     or exists (
       select 1
       from pg_catalog.jsonb_to_recordset(p_items) as x(store_order_item_id uuid, quantity numeric)
       where x.store_order_item_id is null or x.quantity is null or x.quantity <= 0
     ) then
    raise exception 'Each selected order item must be unique and have a positive quantity'
      using errcode = '22023';
  end if;

  v_fingerprint := pg_catalog.md5(
    p_store_order_id::text || '|' || p_items::text || '|' || coalesce(p_customer_note, '')
  );
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_store_order_id::text || ':' || p_request_id::text, 0)
  );

  select * into v_order
  from public.store_orders so
  where so.id = p_store_order_id
  for update;

  if not found then
    raise exception 'Store order not found' using errcode = 'P0002';
  end if;
  if not private.has_store_permission(v_order.store_id, 'pos.sell') then
    raise exception 'POS permission required for this store order' using errcode = '42501';
  end if;

  select * into v_existing
  from public.pos_sales ps
  where ps.store_id = v_order.store_id
    and ps.request_id = p_request_id;

  if found then
    if v_existing.cashier_id <> v_user_id
       or v_existing.request_fingerprint <> v_fingerprint
       or v_existing.source_store_order_id <> p_store_order_id then
      raise exception 'Request id has already been used for a different invoice'
        using errcode = '23505';
    end if;
    return pg_catalog.jsonb_build_object(
      'sale_id', v_existing.id,
      'sale_number', v_existing.sale_number,
      'grand_total_paise', v_existing.grand_total_paise,
      'idempotent_replay', true
    );
  end if;

  if v_order.status not in ('accepted','preparing','ready_for_dispatch') then
    raise exception 'Only accepted orders can be billed before dispatch' using errcode = '23514';
  end if;
  if v_order.payment_status <> 'cod_due' then
    raise exception 'Partial invoicing is currently enabled only for COD orders'
      using errcode = '23514';
  end if;

  if exists (
    select 1
    from pg_catalog.jsonb_to_recordset(p_items) as x(store_order_item_id uuid, quantity numeric)
    left join public.store_order_items oi
      on oi.id = x.store_order_item_id
     and oi.store_order_id = v_order.id
     and oi.store_id = v_order.store_id
    where oi.id is null
  ) then
    raise exception 'One or more selected items do not belong to this store order'
      using errcode = '23514';
  end if;

  for v_item in
    select oi.*, x.quantity as bill_quantity
    from pg_catalog.jsonb_to_recordset(p_items) as x(store_order_item_id uuid, quantity numeric)
    join public.store_order_items oi
      on oi.id = x.store_order_item_id
     and oi.store_order_id = v_order.id
     and oi.store_id = v_order.store_id
    order by oi.sku_id, oi.id
    for update of oi
  loop
    v_requested := v_item.bill_quantity;

    if v_item.accepted_quantity <= 0
       or v_requested > (v_item.accepted_quantity - v_item.billed_quantity)
       or v_requested > v_item.reserved_quantity
       or v_item.reserved_quantity <> (v_item.accepted_quantity - v_item.billed_quantity) then
      raise exception 'Selected quantity exceeds the remaining reserved accepted quantity for item %', v_item.id
        using errcode = '23514';
    end if;
    if v_item.sku_id is null then
      raise exception 'Selected order item has no SKU and cannot be billed' using errcode = '23514';
    end if;

    select * into v_inventory
    from public.store_inventory si
    where si.store_id = v_order.store_id
      and si.sku_id = v_item.sku_id
    for update;

    if not found
       or v_inventory.on_hand_quantity < v_requested
       or v_inventory.reserved_quantity < v_requested then
      raise exception 'Reserved stock is no longer available for order item %', v_item.id
        using errcode = '23514';
    end if;

    select
      coalesce(sum(psi.gross_line_paise), 0)::bigint,
      coalesce(sum(psi.discount_paise), 0)::bigint,
      coalesce(sum(psi.tax_paise), 0)::bigint
    into v_prior_gross, v_prior_discount, v_prior_tax
    from public.pos_sale_items psi
    join public.pos_sales ps on ps.id = psi.sale_id and ps.store_id = psi.store_id
    where psi.source_store_order_item_id = v_item.id
      and ps.source_store_order_id = v_order.id
      and ps.store_id = v_order.store_id
      and ps.status = 'completed';

    v_expected_gross := pg_catalog.round(v_item.unit_price_paise * v_item.accepted_quantity)::bigint;
    v_expected_discount := case
      when v_item.discount_paise > 0
        then pg_catalog.round(v_item.discount_paise * v_item.accepted_quantity / v_item.quantity)::bigint
      else 0
    end;

    if v_item.billed_quantity + v_requested = v_item.accepted_quantity then
      v_gross := v_expected_gross - v_prior_gross;
      v_discount := v_expected_discount - v_prior_discount;
    else
      v_gross := pg_catalog.round(v_item.unit_price_paise * v_requested)::bigint;
      v_discount := least(
        pg_catalog.round(v_expected_discount * v_requested / v_item.accepted_quantity)::bigint,
        v_expected_discount - v_prior_discount
      );
    end if;

    v_discount := greatest(0, least(v_discount, v_gross));
    v_net := v_gross - v_discount;
    v_expected_tax := case
      when v_item.gst_rate_snapshot > 0 then
        pg_catalog.round(
          (v_expected_gross - v_expected_discount)
          - ((v_expected_gross - v_expected_discount) / (1 + v_item.gst_rate_snapshot / 100))
        )::bigint
      else 0
    end;
    if v_item.billed_quantity + v_requested = v_item.accepted_quantity then
      v_tax := greatest(0, v_expected_tax - v_prior_tax);
    else
      v_tax := case
        when v_item.gst_rate_snapshot > 0 then
          pg_catalog.round(v_net - (v_net / (1 + v_item.gst_rate_snapshot / 100)))::bigint
        else 0
      end;
    end if;
    v_tax := least(v_tax, v_net);

    v_subtotal := v_subtotal + v_gross;
    v_discount_total := v_discount_total + v_discount;
    v_tax_total := v_tax_total + v_tax;

    v_sale_items := v_sale_items || pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object(
        'source_store_order_item_id', v_item.id,
        'sku_id', v_item.sku_id,
        'product_title', v_item.product_title_snapshot,
        'brand_name', v_item.brand_name_snapshot,
        'sku_code', v_item.sku_code_snapshot,
        'barcode', v_item.barcode_snapshot,
        'pack_size_label', v_item.pack_size_snapshot,
        'quantity_unit', v_item.quantity_unit_snapshot,
        'quantity', v_requested,
        'unit_price_paise', v_item.unit_price_paise,
        'gross_line_paise', v_gross,
        'discount_paise', v_discount,
        'gst_rate', v_item.gst_rate_snapshot,
        'tax_paise', v_tax,
        'line_total_paise', v_net
      )
    );
  end loop;

  if v_subtotal <= 0 then
    raise exception 'There are no billable quantities selected' using errcode = '23514';
  end if;

  if exists (
    select 1 from public.pos_sales ps
    where ps.source_store_order_id = v_order.id
      and ps.store_id = v_order.store_id
      and ps.status = 'completed'
  ) then
    v_delivery_fee := 0;
  else
    v_delivery_fee := v_order.delivery_fee_paise;
  end if;
  v_grand_total := v_subtotal - v_discount_total + v_delivery_fee;

  v_sale_number := 'LKPOS' || pg_catalog.to_char(pg_catalog.now(), 'YYMMDD')
    || pg_catalog.upper(pg_catalog.substr(pg_catalog.replace(pg_catalog.gen_random_uuid()::text, '-', ''), 1, 8));

  insert into public.pos_sales(
    store_id, organization_id, cashier_id, request_id, request_fingerprint,
    sale_number, item_subtotal_paise, discount_total_paise, tax_total_paise,
    grand_total_paise, customer_note, source_store_order_id, source_order_number,
    delivery_fee_paise
  )
  values (
    v_order.store_id, v_order.organization_id, v_user_id, p_request_id, v_fingerprint,
    v_sale_number, v_subtotal, v_discount_total, v_tax_total, v_grand_total,
    coalesce(nullif(btrim(p_customer_note), ''), 'COD order ' || v_order.order_number),
    v_order.id, v_order.order_number, v_delivery_fee
  )
  returning id into v_sale_id;

  for v_item in
    select e.value
    from pg_catalog.jsonb_array_elements(v_sale_items) e(value)
  loop
    insert into public.pos_sale_items(
      sale_id, store_id, sku_id, product_title_snapshot, brand_name_snapshot,
      sku_code_snapshot, barcode_snapshot, pack_size_snapshot, quantity_unit_snapshot,
      quantity, unit_price_paise, gross_line_paise, discount_paise,
      gst_rate_snapshot, tax_paise, line_total_paise, source_store_order_item_id
    )
    values (
      v_sale_id, v_order.store_id, (v_item.value->>'sku_id')::uuid,
      v_item.value->>'product_title', v_item.value->>'brand_name',
      v_item.value->>'sku_code', v_item.value->>'barcode',
      v_item.value->>'pack_size_label', v_item.value->>'quantity_unit',
      (v_item.value->>'quantity')::numeric, (v_item.value->>'unit_price_paise')::bigint,
      (v_item.value->>'gross_line_paise')::bigint, (v_item.value->>'discount_paise')::bigint,
      (v_item.value->>'gst_rate')::numeric, (v_item.value->>'tax_paise')::bigint,
      (v_item.value->>'line_total_paise')::bigint,
      (v_item.value->>'source_store_order_item_id')::uuid
    );

    update public.store_inventory
    set on_hand_quantity = on_hand_quantity - (v_item.value->>'quantity')::numeric,
        reserved_quantity = reserved_quantity - (v_item.value->>'quantity')::numeric,
        updated_at = pg_catalog.now()
    where store_id = v_order.store_id
      and sku_id = (v_item.value->>'sku_id')::uuid;

    insert into public.inventory_movements(
      store_id, sku_id, movement_type, quantity, on_hand_delta, reserved_delta,
      reference_type, reference_id, note, created_by
    )
    values (
      v_order.store_id, (v_item.value->>'sku_id')::uuid, 'fulfilment',
      (v_item.value->>'quantity')::numeric, -((v_item.value->>'quantity')::numeric),
      -((v_item.value->>'quantity')::numeric), 'store_order', v_order.id,
      'Partial POS bill ' || v_sale_number || ' consumed reserved stock', v_user_id
    );

    update public.store_order_items oi
    set reserved_quantity = oi.reserved_quantity - (v_item.value->>'quantity')::numeric,
        fulfilment_status = case
          when oi.billed_quantity >= oi.accepted_quantity then 'billed'
          else 'reserved'
        end
    where oi.id = (v_item.value->>'source_store_order_item_id')::uuid
      and oi.store_order_id = v_order.id
      and oi.store_id = v_order.store_id;
  end loop;

  update public.store_orders so
  set billed_total_paise = (
        select coalesce(sum(ps.grand_total_paise), 0)::bigint
        from public.pos_sales ps
        where ps.source_store_order_id = so.id
          and ps.store_id = so.store_id
          and ps.status = 'completed'
      ),
      billing_status = case
        when exists (
          select 1 from public.store_order_items oi
          where oi.store_order_id = so.id
            and oi.store_id = so.store_id
            and oi.accepted_quantity > oi.billed_quantity
        ) then 'partially_billed'
        else 'billed'
      end,
      updated_at = pg_catalog.now()
  where so.id = v_order.id
    and so.store_id = v_order.store_id;

  return pg_catalog.jsonb_build_object(
    'sale_id', v_sale_id,
    'sale_number', v_sale_number,
    'status', 'completed',
    'source_store_order_id', v_order.id,
    'order_number', v_order.order_number,
    'item_subtotal_paise', v_subtotal,
    'discount_total_paise', v_discount_total,
    'delivery_fee_paise', v_delivery_fee,
    'tax_total_paise', v_tax_total,
    'grand_total_paise', v_grand_total,
    'billing_status', (select so.billing_status from public.store_orders so where so.id = v_order.id),
    'idempotent_replay', false
  );
end;
$function$;

revoke all on function private.create_lokli_order_pos_partial_sale(uuid,uuid,jsonb,text) from public, anon;
grant execute on function private.create_lokli_order_pos_partial_sale(uuid,uuid,jsonb,text) to authenticated;

commit;
