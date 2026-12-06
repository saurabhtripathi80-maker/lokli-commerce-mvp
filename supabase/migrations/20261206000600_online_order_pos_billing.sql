-- Online order -> POS sale integration.
-- Applied to the lokli-dev project with execute_sql; this file records the reviewed schema change.
alter table public.pos_sales
  add column if not exists source_store_order_id uuid,
  add column if not exists delivery_fee_paise bigint not null default 0;
alter table public.pos_sales
  add constraint pos_sales_delivery_fee_paise_check check (delivery_fee_paise >= 0);
alter table public.pos_sales
  add constraint pos_sales_source_order_fk foreign key (source_store_order_id)
    references public.store_orders(id) on delete restrict;
create unique index if not exists pos_sales_one_sale_per_store_order
  on public.pos_sales(source_store_order_id) where source_store_order_id is not null;
alter table public.pos_sales drop constraint if exists pos_sales_totals_check;
alter table public.pos_sales add constraint pos_sales_totals_check
  check (discount_total_paise <= item_subtotal_paise
    and grand_total_paise = item_subtotal_paise - discount_total_paise + delivery_fee_paise);
alter table public.pos_sale_items add column if not exists source_store_order_item_id uuid;
alter table public.pos_sale_items add constraint pos_sale_items_source_order_item_fk
  foreign key (source_store_order_item_id) references public.store_order_items(id) on delete restrict;
alter table public.store_orders add column if not exists billing_status text not null default 'not_billed';
alter table public.store_orders add constraint store_orders_billing_status_check
  check (billing_status in ('not_billed','billed'));
alter table public.store_order_items drop constraint if exists store_order_items_fulfilment_status_check;
alter table public.store_order_items add constraint store_order_items_fulfilment_status_check
  check (fulfilment_status in ('pending','available','partially_available','unavailable','reserved','billed','fulfilled','released'));

create or replace function public.create_lokli_order_pos_sale(
  p_store_order_id uuid,p_request_id uuid,p_payments jsonb,p_customer_note text default null
)
returns jsonb language plpgsql security definer set search_path=''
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
  v_gross bigint;
  v_discount bigint;
  v_net bigint;
  v_tax bigint;
  v_subtotal bigint := 0;
  v_discount_total bigint := 0;
  v_tax_total bigint := 0;
  v_delivery_fee bigint;
  v_grand_total bigint;
  v_payment_total bigint := 0;
  v_payment jsonb;
  v_method text;
  v_amount bigint;
  v_reference text;
  v_sale_items jsonb := '[]'::jsonb;
  v_payments jsonb := '[]'::jsonb;
begin
  if v_user_id is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if p_store_order_id is null or p_request_id is null then raise exception 'Store order and request id are required' using errcode='22023'; end if;
  if not exists (select 1 from public.store_orders so where so.id=p_store_order_id and private.has_store_permission(so.store_id,'pos.sell')) then
    raise exception 'POS permission required for this store order' using errcode='42501';
  end if;
  if p_payments is null or pg_catalog.jsonb_typeof(p_payments)<>'array' or pg_catalog.jsonb_array_length(p_payments)>10 then
    raise exception 'Payments must be an array with at most 10 entries' using errcode='22023';
  end if;
  if p_customer_note is not null and length(btrim(p_customer_note))>500 then raise exception 'Customer note must be 500 characters or fewer' using errcode='22023'; end if;
  v_fingerprint:=pg_catalog.md5(p_store_order_id::text||'|'||p_payments::text||'|'||coalesce(p_customer_note,''));
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_store_order_id::text||':'||p_request_id::text,0));
  select * into v_existing from public.pos_sales
    where store_id=(select store_id from public.store_orders where id=p_store_order_id) and request_id=p_request_id;
  if found then
    if v_existing.cashier_id<>v_user_id or v_existing.request_fingerprint<>v_fingerprint or v_existing.source_store_order_id<>p_store_order_id then
      raise exception 'Request id has already been used for a different sale' using errcode='23505';
    end if;
    return pg_catalog.jsonb_build_object('sale_id',v_existing.id,'sale_number',v_existing.sale_number,'grand_total_paise',v_existing.grand_total_paise,'idempotent_replay',true);
  end if;
  select * into v_order from public.store_orders where id=p_store_order_id for update;
  if not found then raise exception 'Store order not found' using errcode='P0002'; end if;
  if not private.has_store_permission(v_order.store_id,'pos.sell') then raise exception 'POS permission required for this store order' using errcode='42501'; end if;
  if v_order.status not in ('accepted','preparing','ready_for_dispatch') then raise exception 'Only accepted orders can be billed before dispatch' using errcode='23514'; end if;
  if v_order.billing_status<>'not_billed' then raise exception 'This online order has already been billed' using errcode='23505'; end if;
  v_delivery_fee:=v_order.delivery_fee_paise;
  for v_item in select oi.* from public.store_order_items oi
    where oi.store_order_id=v_order.id and oi.store_id=v_order.store_id order by oi.sku_id,oi.id for update
  loop
    if v_item.accepted_quantity<=0 then continue; end if;
    if v_item.sku_id is null or v_item.reserved_quantity<>v_item.accepted_quantity then
      raise exception 'Reserved quantity mismatch for order item %',v_item.id using errcode='23514';
    end if;
    select * into v_inventory from public.store_inventory
      where store_id=v_order.store_id and sku_id=v_item.sku_id for update;
    if not found or v_inventory.on_hand_quantity<v_item.reserved_quantity or v_inventory.reserved_quantity<v_item.reserved_quantity then
      raise exception 'Reserved stock is no longer available for order item %',v_item.id using errcode='23514';
    end if;
    v_gross:=pg_catalog.round(v_item.unit_price_paise*v_item.accepted_quantity)::bigint;
    v_discount:=case when v_item.discount_paise>0 then pg_catalog.round(v_item.discount_paise*v_item.accepted_quantity/v_item.quantity)::bigint else 0 end;
    v_discount:=least(v_discount,v_gross);
    v_net:=v_gross-v_discount;
    v_tax:=case when v_item.gst_rate_snapshot>0 then pg_catalog.round(v_net-(v_net/(1+v_item.gst_rate_snapshot/100)))::bigint else 0 end;
    v_subtotal:=v_subtotal+v_gross; v_discount_total:=v_discount_total+v_discount; v_tax_total:=v_tax_total+v_tax;
    v_sale_items:=v_sale_items||pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
      'source_store_order_item_id',v_item.id,'sku_id',v_item.sku_id,'product_title',v_item.product_title_snapshot,
      'brand_name',v_item.brand_name_snapshot,'sku_code',v_item.sku_code_snapshot,'barcode',v_item.barcode_snapshot,
      'pack_size_label',v_item.pack_size_snapshot,'quantity_unit',v_item.quantity_unit_snapshot,
      'quantity',v_item.accepted_quantity,'unit_price_paise',v_item.unit_price_paise,'gross_line_paise',v_gross,
      'discount_paise',v_discount,'gst_rate',v_item.gst_rate_snapshot,'tax_paise',v_tax,'line_total_paise',v_net
    ));
  end loop;
  if v_subtotal<=0 then raise exception 'There are no available items to bill in this order' using errcode='23514'; end if;
  v_grand_total:=v_subtotal-v_discount_total+v_delivery_fee;
  if v_order.payment_status='paid' then
    if pg_catalog.jsonb_array_length(p_payments)<>0 then raise exception 'This order is already paid; do not collect payment again' using errcode='23514'; end if;
  else
    for v_payment in select e.value from pg_catalog.jsonb_array_elements(p_payments) e(value) loop
      v_method:=lower(btrim(v_payment->>'method'));
      if v_method not in ('cash','upi','card','other') then raise exception 'Unsupported payment method' using errcode='22023'; end if;
      v_amount:=(v_payment->>'amount_paise')::bigint;
      if v_amount is null or v_amount<=0 then raise exception 'Payment amount must be positive integer paise' using errcode='22023'; end if;
      v_reference:=nullif(btrim(v_payment->>'reference_note'),'');
      if v_reference is not null and length(v_reference)>100 then raise exception 'Payment reference must be 100 characters or fewer' using errcode='22023'; end if;
      v_payment_total:=v_payment_total+v_amount;
      v_payments:=v_payments||pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('method',v_method,'amount_paise',v_amount,'reference_note',v_reference));
    end loop;
    if v_payment_total<>v_grand_total then raise exception 'Payment total must exactly match the adjusted online order bill' using errcode='23514'; end if;
  end if;
  v_sale_number:='LKPOS'||pg_catalog.to_char(pg_catalog.now(),'YYMMDD')||pg_catalog.upper(pg_catalog.substr(pg_catalog.replace(pg_catalog.gen_random_uuid()::text,'-',''),1,8));
  insert into public.pos_sales(store_id,organization_id,cashier_id,request_id,request_fingerprint,sale_number,item_subtotal_paise,discount_total_paise,tax_total_paise,grand_total_paise,customer_note,source_store_order_id,delivery_fee_paise)
  values(v_order.store_id,v_order.organization_id,v_user_id,p_request_id,v_fingerprint,v_sale_number,v_subtotal,v_discount_total,v_tax_total,v_grand_total,
    coalesce(nullif(btrim(p_customer_note),''),'Online order '||v_order.order_number),v_order.id,v_delivery_fee) returning id into v_sale_id;
  for v_item in select e.value from pg_catalog.jsonb_array_elements(v_sale_items) e(value) loop
    insert into public.pos_sale_items(sale_id,store_id,sku_id,product_title_snapshot,brand_name_snapshot,sku_code_snapshot,barcode_snapshot,pack_size_snapshot,quantity_unit_snapshot,quantity,unit_price_paise,gross_line_paise,discount_paise,gst_rate_snapshot,tax_paise,line_total_paise,source_store_order_item_id)
    values(v_sale_id,v_order.store_id,(v_item.value->>'sku_id')::uuid,v_item.value->>'product_title',v_item.value->>'brand_name',v_item.value->>'sku_code',v_item.value->>'barcode',v_item.value->>'pack_size_label',v_item.value->>'quantity_unit',
      (v_item.value->>'quantity')::numeric,(v_item.value->>'unit_price_paise')::bigint,(v_item.value->>'gross_line_paise')::bigint,(v_item.value->>'discount_paise')::bigint,(v_item.value->>'gst_rate')::numeric,(v_item.value->>'tax_paise')::bigint,(v_item.value->>'line_total_paise')::bigint,(v_item.value->>'source_store_order_item_id')::uuid);
    update public.store_inventory set on_hand_quantity=on_hand_quantity-(v_item.value->>'quantity')::numeric,reserved_quantity=reserved_quantity-(v_item.value->>'quantity')::numeric,updated_at=pg_catalog.now()
      where store_id=v_order.store_id and sku_id=(v_item.value->>'sku_id')::uuid;
    insert into public.inventory_movements(store_id,sku_id,movement_type,quantity,on_hand_delta,reserved_delta,reference_type,reference_id,note,created_by)
    values(v_order.store_id,(v_item.value->>'sku_id')::uuid,'fulfilment',(v_item.value->>'quantity')::numeric,-((v_item.value->>'quantity')::numeric),-((v_item.value->>'quantity')::numeric),'store_order',v_order.id,'POS bill '||v_sale_number||' consumed reserved stock',v_user_id);
    update public.store_order_items set reserved_quantity=0,fulfilment_status='billed' where id=(v_item.value->>'source_store_order_item_id')::uuid;
  end loop;
  for v_payment in select e.value from pg_catalog.jsonb_array_elements(v_payments) e(value) loop
    insert into public.pos_payments(sale_id,store_id,payment_method,amount_paise,reference_note,received_by)
    values(v_sale_id,v_order.store_id,v_payment.value->>'method',(v_payment.value->>'amount_paise')::bigint,v_payment.value->>'reference_note',v_user_id);
  end loop;
  update public.store_orders set billing_status='billed',payment_status=case when payment_status='paid' then payment_status else 'paid' end,updated_at=pg_catalog.now() where id=v_order.id;
  return pg_catalog.jsonb_build_object('sale_id',v_sale_id,'sale_number',v_sale_number,'status','completed','source_store_order_id',v_order.id,'order_number',v_order.order_number,'item_subtotal_paise',v_subtotal,'discount_total_paise',v_discount_total,'delivery_fee_paise',v_delivery_fee,'tax_total_paise',v_tax_total,'grand_total_paise',v_grand_total,'idempotent_replay',false);
end;
$function$;
revoke all on function public.create_lokli_order_pos_sale(uuid,uuid,jsonb,text) from public,anon;
grant execute on function public.create_lokli_order_pos_sale(uuid,uuid,jsonb,text) to authenticated;


-- On delivery, mark items already billed at POS as fulfilled.
create or replace function private.consume_reserved_order_stock_on_delivery()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_item record;
  v_updated integer;
begin
  if new.event_type <> 'delivered' then return new; end if;

  for v_item in
    select oi.id, oi.sku_id, oi.reserved_quantity
    from public.store_order_items oi
    where oi.store_order_id = new.store_order_id
      and oi.store_id = new.store_id
      and oi.reserved_quantity > 0
      and oi.sku_id is not null
    order by oi.sku_id, oi.id
    for update
  loop
    update public.store_inventory
    set on_hand_quantity = on_hand_quantity - v_item.reserved_quantity,
        reserved_quantity = reserved_quantity - v_item.reserved_quantity,
        updated_at = now()
    where store_id = new.store_id
      and sku_id = v_item.sku_id
      and on_hand_quantity >= v_item.reserved_quantity
      and reserved_quantity >= v_item.reserved_quantity;

    get diagnostics v_updated = row_count;
    if v_updated <> 1 then
      raise exception 'Reserved stock could not be fulfilled for SKU %', v_item.sku_id using errcode = '23514';
    end if;

    insert into public.inventory_movements(
      store_id, sku_id, movement_type, quantity, on_hand_delta, reserved_delta,
      reference_type, reference_id, note, created_by
    ) values (
      new.store_id, v_item.sku_id, 'fulfilment', v_item.reserved_quantity,
      -v_item.reserved_quantity, -v_item.reserved_quantity,
      'store_order', new.store_order_id, 'Delivered order; reserved stock consumed', new.created_by
    );

    update public.store_order_items
    set reserved_quantity = 0, fulfilment_status = 'fulfilled'
    where id = v_item.id;
  end loop;

  -- Items already consumed at POS billing are completed when delivery is confirmed.
  update public.store_order_items
  set fulfilment_status = 'fulfilled'
  where store_order_id = new.store_order_id
    and store_id = new.store_id
    and fulfilment_status = 'billed'
    and reserved_quantity = 0;

  return new;
end;
$function$;
revoke all on function private.consume_reserved_order_stock_on_delivery() from public, anon, authenticated;

-- Persist the human-readable online order number on the POS receipt.
alter table public.pos_sales add column if not exists source_order_number text;
create or replace function public.create_lokli_order_pos_sale(
  p_store_order_id uuid,p_request_id uuid,p_payments jsonb,p_customer_note text default null
)
returns jsonb language plpgsql security definer set search_path=''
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
  v_gross bigint; v_discount bigint; v_net bigint; v_tax bigint;
  v_subtotal bigint:=0; v_discount_total bigint:=0; v_tax_total bigint:=0;
  v_delivery_fee bigint; v_grand_total bigint; v_payment_total bigint:=0;
  v_payment jsonb; v_method text; v_amount bigint; v_reference text;
  v_sale_items jsonb:='[]'::jsonb; v_payments jsonb:='[]'::jsonb;
begin
  if v_user_id is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if p_store_order_id is null or p_request_id is null then raise exception 'Store order and request id are required' using errcode='22023'; end if;
  if not exists(select 1 from public.store_orders so where so.id=p_store_order_id and private.has_store_permission(so.store_id,'pos.sell')) then
    raise exception 'POS permission required for this store order' using errcode='42501';
  end if;
  if p_payments is null or pg_catalog.jsonb_typeof(p_payments)<>'array' or pg_catalog.jsonb_array_length(p_payments)>10 then
    raise exception 'Payments must be an array with at most 10 entries' using errcode='22023';
  end if;
  if p_customer_note is not null and length(btrim(p_customer_note))>500 then raise exception 'Customer note must be 500 characters or fewer' using errcode='22023'; end if;
  v_fingerprint:=pg_catalog.md5(p_store_order_id::text||'|'||p_payments::text||'|'||coalesce(p_customer_note,''));
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_store_order_id::text||':'||p_request_id::text,0));
  select * into v_existing from public.pos_sales where store_id=(select store_id from public.store_orders where id=p_store_order_id) and request_id=p_request_id;
  if found then
    if v_existing.cashier_id<>v_user_id or v_existing.request_fingerprint<>v_fingerprint or v_existing.source_store_order_id<>p_store_order_id then
      raise exception 'Request id has already been used for a different sale' using errcode='23505';
    end if;
    return pg_catalog.jsonb_build_object('sale_id',v_existing.id,'sale_number',v_existing.sale_number,'grand_total_paise',v_existing.grand_total_paise,'idempotent_replay',true);
  end if;
  select * into v_order from public.store_orders where id=p_store_order_id for update;
  if not found then raise exception 'Store order not found' using errcode='P0002'; end if;
  if not private.has_store_permission(v_order.store_id,'pos.sell') then raise exception 'POS permission required for this store order' using errcode='42501'; end if;
  if v_order.status not in ('accepted','preparing','ready_for_dispatch') then raise exception 'Only accepted orders can be billed before dispatch' using errcode='23514'; end if;
  if v_order.billing_status<>'not_billed' then raise exception 'This online order has already been billed' using errcode='23505'; end if;
  v_delivery_fee:=v_order.delivery_fee_paise;
  for v_item in select oi.* from public.store_order_items oi where oi.store_order_id=v_order.id and oi.store_id=v_order.store_id order by oi.sku_id,oi.id for update loop
    if v_item.accepted_quantity<=0 then continue; end if;
    if v_item.sku_id is null or v_item.reserved_quantity<>v_item.accepted_quantity then raise exception 'Reserved quantity mismatch for order item %',v_item.id using errcode='23514'; end if;
    select * into v_inventory from public.store_inventory where store_id=v_order.store_id and sku_id=v_item.sku_id for update;
    if not found or v_inventory.on_hand_quantity<v_item.reserved_quantity or v_inventory.reserved_quantity<v_item.reserved_quantity then raise exception 'Reserved stock is no longer available for order item %',v_item.id using errcode='23514'; end if;
    v_gross:=pg_catalog.round(v_item.unit_price_paise*v_item.accepted_quantity)::bigint;
    v_discount:=case when v_item.discount_paise>0 then pg_catalog.round(v_item.discount_paise*v_item.accepted_quantity/v_item.quantity)::bigint else 0 end;
    v_discount:=least(v_discount,v_gross); v_net:=v_gross-v_discount;
    v_tax:=case when v_item.gst_rate_snapshot>0 then pg_catalog.round(v_net-(v_net/(1+v_item.gst_rate_snapshot/100)))::bigint else 0 end;
    v_subtotal:=v_subtotal+v_gross; v_discount_total:=v_discount_total+v_discount; v_tax_total:=v_tax_total+v_tax;
    v_sale_items:=v_sale_items||pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
      'source_store_order_item_id',v_item.id,'sku_id',v_item.sku_id,'product_title',v_item.product_title_snapshot,'brand_name',v_item.brand_name_snapshot,
      'sku_code',v_item.sku_code_snapshot,'barcode',v_item.barcode_snapshot,'pack_size_label',v_item.pack_size_snapshot,'quantity_unit',v_item.quantity_unit_snapshot,
      'quantity',v_item.accepted_quantity,'unit_price_paise',v_item.unit_price_paise,'gross_line_paise',v_gross,'discount_paise',v_discount,
      'gst_rate',v_item.gst_rate_snapshot,'tax_paise',v_tax,'line_total_paise',v_net));
  end loop;
  if v_subtotal<=0 then raise exception 'There are no available items to bill in this order' using errcode='23514'; end if;
  v_grand_total:=v_subtotal-v_discount_total+v_delivery_fee;
  if v_order.payment_status='paid' then
    if pg_catalog.jsonb_array_length(p_payments)<>0 then raise exception 'This order is already paid; do not collect payment again' using errcode='23514'; end if;
  else
    for v_payment in select e.value from pg_catalog.jsonb_array_elements(p_payments) e(value) loop
      v_method:=lower(btrim(v_payment->>'method'));
      if v_method not in ('cash','upi','card','other') then raise exception 'Unsupported payment method' using errcode='22023'; end if;
      v_amount:=(v_payment->>'amount_paise')::bigint;
      if v_amount is null or v_amount<=0 then raise exception 'Payment amount must be positive integer paise' using errcode='22023'; end if;
      v_reference:=nullif(btrim(v_payment->>'reference_note'),'');
      if v_reference is not null and length(v_reference)>100 then raise exception 'Payment reference must be 100 characters or fewer' using errcode='22023'; end if;
      v_payment_total:=v_payment_total+v_amount;
      v_payments:=v_payments||pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('method',v_method,'amount_paise',v_amount,'reference_note',v_reference));
    end loop;
    if v_payment_total<>v_grand_total then raise exception 'Payment total must exactly match the adjusted online order bill' using errcode='23514'; end if;
  end if;
  v_sale_number:='LKPOS'||pg_catalog.to_char(pg_catalog.now(),'YYMMDD')||pg_catalog.upper(pg_catalog.substr(pg_catalog.replace(pg_catalog.gen_random_uuid()::text,'-',''),1,8));
  insert into public.pos_sales(store_id,organization_id,cashier_id,request_id,request_fingerprint,sale_number,item_subtotal_paise,discount_total_paise,tax_total_paise,grand_total_paise,customer_note,source_store_order_id,source_order_number,delivery_fee_paise)
  values(v_order.store_id,v_order.organization_id,v_user_id,p_request_id,v_fingerprint,v_sale_number,v_subtotal,v_discount_total,v_tax_total,v_grand_total,
    coalesce(nullif(btrim(p_customer_note),''),'Online order '||v_order.order_number),v_order.id,v_order.order_number,v_delivery_fee) returning id into v_sale_id;
  for v_item in select e.value from pg_catalog.jsonb_array_elements(v_sale_items) e(value) loop
    insert into public.pos_sale_items(sale_id,store_id,sku_id,product_title_snapshot,brand_name_snapshot,sku_code_snapshot,barcode_snapshot,pack_size_snapshot,quantity_unit_snapshot,quantity,unit_price_paise,gross_line_paise,discount_paise,gst_rate_snapshot,tax_paise,line_total_paise,source_store_order_item_id)
    values(v_sale_id,v_order.store_id,(v_item.value->>'sku_id')::uuid,v_item.value->>'product_title',v_item.value->>'brand_name',v_item.value->>'sku_code',v_item.value->>'barcode',v_item.value->>'pack_size_label',v_item.value->>'quantity_unit',
      (v_item.value->>'quantity')::numeric,(v_item.value->>'unit_price_paise')::bigint,(v_item.value->>'gross_line_paise')::bigint,(v_item.value->>'discount_paise')::bigint,(v_item.value->>'gst_rate')::numeric,(v_item.value->>'tax_paise')::bigint,(v_item.value->>'line_total_paise')::bigint,(v_item.value->>'source_store_order_item_id')::uuid);
    update public.store_inventory set on_hand_quantity=on_hand_quantity-(v_item.value->>'quantity')::numeric,reserved_quantity=reserved_quantity-(v_item.value->>'quantity')::numeric,updated_at=pg_catalog.now()
      where store_id=v_order.store_id and sku_id=(v_item.value->>'sku_id')::uuid;
    insert into public.inventory_movements(store_id,sku_id,movement_type,quantity,on_hand_delta,reserved_delta,reference_type,reference_id,note,created_by)
    values(v_order.store_id,(v_item.value->>'sku_id')::uuid,'fulfilment',(v_item.value->>'quantity')::numeric,-((v_item.value->>'quantity')::numeric),-((v_item.value->>'quantity')::numeric),'store_order',v_order.id,'POS bill '||v_sale_number||' consumed reserved stock',v_user_id);
    update public.store_order_items set reserved_quantity=0,fulfilment_status='billed' where id=(v_item.value->>'source_store_order_item_id')::uuid;
  end loop;
  for v_payment in select e.value from pg_catalog.jsonb_array_elements(v_payments) e(value) loop
    insert into public.pos_payments(sale_id,store_id,payment_method,amount_paise,reference_note,received_by)
    values(v_sale_id,v_order.store_id,v_payment.value->>'method',(v_payment.value->>'amount_paise')::bigint,v_payment.value->>'reference_note',v_user_id);
  end loop;
  update public.store_orders set billing_status='billed',payment_status=case when payment_status='paid' then payment_status else 'paid' end,updated_at=pg_catalog.now() where id=v_order.id;
  return pg_catalog.jsonb_build_object('sale_id',v_sale_id,'sale_number',v_sale_number,'status','completed','source_store_order_id',v_order.id,'order_number',v_order.order_number,'item_subtotal_paise',v_subtotal,'discount_total_paise',v_discount_total,'delivery_fee_paise',v_delivery_fee,'tax_total_paise',v_tax_total,'grand_total_paise',v_grand_total,'idempotent_replay',false);
end;
$function$;
revoke all on function public.create_lokli_order_pos_sale(uuid,uuid,jsonb,text) from public,anon;
grant execute on function public.create_lokli_order_pos_sale(uuid,uuid,jsonb,text) to authenticated;

-- Guard prepaid/authorized orders and persist the final adjusted bill amount.
alter table public.store_orders add column if not exists billed_total_paise bigint;
alter table public.store_orders add constraint store_orders_billed_total_paise_check
  check (billed_total_paise is null or billed_total_paise >= 0);

create or replace function private.guard_online_order_pos_sale()
returns trigger language plpgsql security definer set search_path=''
as $function$
declare v_order public.store_orders%rowtype;
begin
  if new.source_store_order_id is null then return new; end if;
  select * into v_order from public.store_orders
  where id=new.source_store_order_id and store_id=new.store_id for update;
  if not found then raise exception 'Linked online order does not belong to this store' using errcode='23503'; end if;
  if v_order.payment_status='authorized' then
    raise exception 'Online payment is only authorized, not captured. Complete payment capture before POS billing.' using errcode='23514';
  end if;
  if v_order.payment_status='paid' and new.grand_total_paise<>v_order.grand_total_paise then
    raise exception 'Prepaid order has unavailable items or an adjusted total. Refund/adjustment must be handled before POS billing.' using errcode='23514';
  end if;
  return new;
end;
$function$;
revoke all on function private.guard_online_order_pos_sale() from public,anon,authenticated;
drop trigger if exists pos_sales_guard_online_order on public.pos_sales;
create trigger pos_sales_guard_online_order before insert on public.pos_sales
for each row execute function private.guard_online_order_pos_sale();

create or replace function private.sync_online_order_billed_total()
returns trigger language plpgsql security definer set search_path=''
as $function$
begin
  if new.source_store_order_id is not null then
    update public.store_orders
    set billing_status='billed',
        billed_total_paise=new.grand_total_paise,
        payment_status=case when payment_status='paid' then payment_status else 'paid' end,
        updated_at=now()
    where id=new.source_store_order_id and store_id=new.store_id;
  end if;
  return new;
end;
$function$;
revoke all on function private.sync_online_order_billed_total() from public,anon,authenticated;
drop trigger if exists pos_sales_sync_online_order on public.pos_sales;
create trigger pos_sales_sync_online_order after insert on public.pos_sales
for each row execute function private.sync_online_order_billed_total();