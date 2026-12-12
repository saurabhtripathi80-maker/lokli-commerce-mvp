-- Require every new inward stock posting to be backed by a matching, unconsumed batch.
-- Preserve the existing public RPC contract for all non-inward movement types.
CREATE OR REPLACE FUNCTION public.record_lokli_inventory_movement(
  p_store_id uuid,
  p_sku_id uuid,
  p_movement_type text,
  p_quantity numeric,
  p_reference_type text DEFAULT NULL::text,
  p_reference_id uuid DEFAULT NULL::uuid,
  p_note text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
declare
  v_user_id uuid := (select auth.uid());
  v_org_id uuid;
  v_role_allowed boolean := false;
  v_inventory_id uuid;
  v_on_hand numeric(14,3);
  v_reserved numeric(14,3);
  v_on_hand_delta numeric(14,3) := 0;
  v_reserved_delta numeric(14,3) := 0;
  v_role_owner_admin boolean := false;
  v_batch_quantity numeric(14,3);
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if p_store_id is null or p_sku_id is null or p_movement_type is null or p_quantity is null then
    raise exception 'Store, SKU, movement type and quantity are required' using errcode = '22023';
  end if;

  if p_quantity = 0 or p_quantity <> pg_catalog.round(p_quantity, 3) then
    raise exception 'Quantity must be non-zero and have at most three decimal places' using errcode = '22023';
  end if;

  if p_note is not null and length(btrim(p_note)) > 500 then
    raise exception 'Note must be 500 characters or fewer' using errcode = '22023';
  end if;

  if p_reference_type is not null and length(btrim(p_reference_type)) > 40 then
    raise exception 'Reference type must be 40 characters or fewer' using errcode = '22023';
  end if;

  select s.organization_id into v_org_id
  from public.stores s
  join public.organizations o on o.id = s.organization_id
  where s.id = p_store_id
    and o.organization_type = 'retailer'
    and o.status <> 'suspended'
    and s.status <> 'suspended';

  if v_org_id is null then
    raise exception 'Retailer store not found or unavailable' using errcode = 'P0002';
  end if;

  v_role_owner_admin := private.has_org_role(v_org_id, array['owner','admin']::text[]);

  if not v_role_owner_admin then
    if p_movement_type = 'sale' then
      v_role_allowed := private.has_store_role(p_store_id, array['owner','admin','manager','cashier']::text[]);
    else
      v_role_allowed := private.has_store_role(p_store_id, array['owner','admin','manager','stock_manager']::text[]);
    end if;
  else
    v_role_allowed := true;
  end if;

  if not v_role_allowed then
    raise exception 'You do not have permission to record this inventory movement' using errcode = '42501';
  end if;

  if p_movement_type not in ('inward','sale','return','damage','expiry','adjustment','reservation','release') then
    raise exception 'Unsupported inventory movement type' using errcode = '22023';
  end if;

  -- Public callers cannot manufacture saleable stock by posting an arbitrary
  -- "inward" movement. The supported receipt paths create the batch first and
  -- then call this RPC inside the same transaction.
  if p_movement_type = 'inward' then
    if p_reference_id is null then
      raise exception 'Batch reference is required for stock inward' using errcode = '22023';
    end if;

    if p_reference_type = 'supplier_grn' then
      -- One GRN can contain several lots for a SKU. Lock every eligible lot
      -- before summing so a concurrent replay cannot post the same lots twice.
      perform 1
      from public.inventory_batches b
      join public.purchase_goods_receipt_items ri on ri.id = b.goods_receipt_item_id
      join public.purchase_goods_receipts gr on gr.id = ri.goods_receipt_id
      where ri.goods_receipt_id = p_reference_id
        and gr.store_id = p_store_id
        and ri.sku_id = p_sku_id
        and b.store_id = p_store_id
        and b.sku_id = p_sku_id
        and b.source_movement_id is null
        and b.remaining_quantity = b.quantity_received
      for update of b;

      select coalesce(sum(b.quantity_received), 0)
      into v_batch_quantity
      from public.inventory_batches b
      join public.purchase_goods_receipt_items ri on ri.id = b.goods_receipt_item_id
      join public.purchase_goods_receipts gr on gr.id = ri.goods_receipt_id
      where ri.goods_receipt_id = p_reference_id
        and gr.store_id = p_store_id
        and ri.sku_id = p_sku_id
        and b.store_id = p_store_id
        and b.sku_id = p_sku_id
        and b.source_movement_id is null
        and b.remaining_quantity = b.quantity_received;

    elsif p_reference_type in ('manual_batch_inward','purchase_invoice_grn_batch') then
      select b.quantity_received
      into v_batch_quantity
      from public.inventory_batches b
      where b.id = p_reference_id
        and b.store_id = p_store_id
        and b.sku_id = p_sku_id
        and b.source_movement_id is null
        and b.remaining_quantity = b.quantity_received
        and (
          (p_reference_type = 'manual_batch_inward'
            and b.goods_receipt_item_id is null
            and b.purchase_invoice_grn_item_id is null)
          or
          (p_reference_type = 'purchase_invoice_grn_batch'
            and b.purchase_invoice_grn_item_id is not null)
        )
      for update;

    else
      raise exception 'Stock inward must use a supported batch-backed receipt workflow' using errcode = '22023';
    end if;

    if v_batch_quantity is null or v_batch_quantity <> p_quantity then
      raise exception 'Stock inward quantity must exactly match an unposted inventory batch' using errcode = '23514';
    end if;
  end if;

  -- Positive physical-count adjustments add saleable stock and therefore
  -- must carry the same batch provenance as ordinary inward stock.
  if p_movement_type = 'adjustment' and p_quantity > 0 then
    if p_reference_type IS DISTINCT FROM 'manual_batch_adjustment' or p_reference_id is null then
      raise exception 'Positive stock adjustments must use the batch-backed adjustment workflow' using errcode = '22023';
    end if;

    select b.quantity_received
    into v_batch_quantity
    from public.inventory_batches b
    where b.id = p_reference_id
      and b.store_id = p_store_id
      and b.sku_id = p_sku_id
      and b.source_movement_id is null
      and b.remaining_quantity = b.quantity_received
      and b.goods_receipt_item_id is null
      and b.purchase_invoice_grn_item_id is null
    for update;

    if v_batch_quantity is null or v_batch_quantity <> p_quantity then
      raise exception 'Positive adjustment quantity must exactly match an unposted batch' using errcode = '23514';
    end if;
  end if;

  if p_movement_type = 'adjustment' then
    v_on_hand_delta := p_quantity;
  elsif p_movement_type in ('inward','return') then
    if p_quantity < 0 then
      raise exception 'Inward and return quantities must be positive' using errcode = '22023';
    end if;
    v_on_hand_delta := p_quantity;
  elsif p_movement_type in ('sale','damage','expiry') then
    if p_quantity < 0 then
      raise exception 'Sale, damage and expiry quantities must be positive' using errcode = '22023';
    end if;
    v_on_hand_delta := -p_quantity;
  elsif p_movement_type = 'reservation' then
    if p_quantity < 0 then
      raise exception 'Reservation quantity must be positive' using errcode = '22023';
    end if;
    v_reserved_delta := p_quantity;
  elsif p_movement_type = 'release' then
    if p_quantity < 0 then
      raise exception 'Release quantity must be positive' using errcode = '22023';
    end if;
    v_reserved_delta := -p_quantity;
  end if;

  insert into public.store_inventory(store_id, sku_id)
  values (p_store_id, p_sku_id)
  on conflict (store_id, sku_id) do nothing;

  select i.id, i.on_hand_quantity, i.reserved_quantity
  into v_inventory_id, v_on_hand, v_reserved
  from public.store_inventory i
  where i.store_id = p_store_id and i.sku_id = p_sku_id
  for update;

  if v_on_hand + v_on_hand_delta < 0 then
    raise exception 'Insufficient physical stock for this movement' using errcode = '23514';
  end if;

  if v_reserved + v_reserved_delta < 0 then
    raise exception 'Release quantity exceeds reserved stock' using errcode = '23514';
  end if;

  if v_reserved + v_reserved_delta > v_on_hand + v_on_hand_delta then
    raise exception 'Available stock cannot become negative while reservations exist' using errcode = '23514';
  end if;

  update public.store_inventory
  set on_hand_quantity = v_on_hand + v_on_hand_delta,
      reserved_quantity = v_reserved + v_reserved_delta,
      updated_at = pg_catalog.now()
  where id = v_inventory_id;

  insert into public.inventory_movements(
    store_id, sku_id, movement_type, quantity,
    on_hand_delta, reserved_delta, reference_type,
    reference_id, note, created_by
  ) values (
    p_store_id, p_sku_id, p_movement_type, p_quantity,
    v_on_hand_delta, v_reserved_delta, nullif(btrim(p_reference_type), ''),
    p_reference_id, nullif(btrim(p_note), ''), v_user_id
  );

  return pg_catalog.jsonb_build_object(
    'inventory_id', v_inventory_id,
    'store_id', p_store_id,
    'sku_id', p_sku_id,
    'movement_type', p_movement_type,
    'quantity', p_quantity,
    'on_hand_quantity', v_on_hand + v_on_hand_delta,
    'reserved_quantity', v_reserved + v_reserved_delta,
    'available_quantity', v_on_hand + v_on_hand_delta - v_reserved - v_reserved_delta
  );
end;
$function$;

revoke all on function public.record_lokli_inventory_movement(uuid,uuid,text,numeric,text,uuid,text) from public, anon;
grant execute on function public.record_lokli_inventory_movement(uuid,uuid,text,numeric,text,uuid,text) to authenticated;


-- Positive count corrections are recorded as traceable batches, not as untracked stock.
-- The dedicated RPC keeps batch creation, movement posting and source linking atomic.
CREATE OR REPLACE FUNCTION public.record_lokli_inventory_batch_adjustment(
  p_store_id uuid,
  p_sku_id uuid,
  p_quantity numeric,
  p_batch_number text,
  p_manufactured_on date DEFAULT NULL::date,
  p_expires_on date DEFAULT NULL::date,
  p_note text DEFAULT NULL::text,
  p_unit_cost_paise bigint DEFAULT NULL::bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
declare
  v_batch_id uuid;
  v_movement jsonb;
  v_movement_id uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_store_id is null or p_sku_id is null then
    raise exception 'Store and SKU are required' using errcode = '22023';
  end if;
  if p_quantity is null or p_quantity <= 0 or p_quantity <> round(p_quantity,3) then
    raise exception 'Adjustment quantity must be positive with up to three decimal places' using errcode = '22023';
  end if;
  if p_batch_number is null or length(btrim(p_batch_number)) not between 1 and 80 then
    raise exception 'Batch / lot reference is required (maximum 80 characters)' using errcode = '22023';
  end if;
  if length(btrim(coalesce(p_note,''))) < 5 then
    raise exception 'Add a clear reason for the positive stock adjustment (at least 5 characters)' using errcode = '22023';
  end if;
  if p_manufactured_on is not null and p_expires_on is not null and p_expires_on < p_manufactured_on then
    raise exception 'Expiry date cannot be earlier than manufacturing date' using errcode = '22023';
  end if;
  if p_unit_cost_paise is not null and (p_unit_cost_paise < 0 or p_unit_cost_paise > 100000000) then
    raise exception 'Unit cost is outside the supported range' using errcode = '22023';
  end if;
  if not private.has_store_permission(p_store_id,'inventory.adjust') then
    raise exception 'Inventory adjustment permission required' using errcode = '42501';
  end if;
  if not exists(
    select 1 from public.product_skus s
    join public.products p on p.id=s.product_id
    where s.id=p_sku_id and s.status='active' and p.status='active'
  ) then
    raise exception 'Active SKU not found' using errcode = 'P0002';
  end if;

  insert into public.inventory_batches(
    store_id,sku_id,batch_number,manufactured_on,expires_on,
    quantity_received,remaining_quantity,unit_cost_paise
  ) values (
    p_store_id,p_sku_id,btrim(p_batch_number),p_manufactured_on,p_expires_on,
    p_quantity,p_quantity,p_unit_cost_paise
  ) returning id into v_batch_id;

  v_movement := public.record_lokli_inventory_movement(
    p_store_id,p_sku_id,'adjustment',p_quantity,
    'manual_batch_adjustment',v_batch_id,btrim(p_note)
  );
  select id into v_movement_id
  from public.inventory_movements
  where reference_type='manual_batch_adjustment' and reference_id=v_batch_id;
  update public.inventory_batches set source_movement_id=v_movement_id where id=v_batch_id;

  return jsonb_build_object(
    'batch_id',v_batch_id,'movement_id',v_movement_id,
    'inventory',v_movement,'batch_tracking_enabled',true,
    'cost_recorded',p_unit_cost_paise is not null
  );
end;
$function$;

revoke all on function public.record_lokli_inventory_batch_adjustment(uuid,uuid,numeric,text,date,date,text,bigint) from public,anon;
grant execute on function public.record_lokli_inventory_batch_adjustment(uuid,uuid,numeric,text,date,date,text,bigint) to authenticated;
