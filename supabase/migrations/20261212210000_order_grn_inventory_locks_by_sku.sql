-- Process GRN lines in a stable SKU order so concurrent multi-SKU receipts
-- acquire inventory aggregate locks consistently and avoid opposite-order deadlocks.
begin;

CREATE OR REPLACE FUNCTION private.receive_lokli_purchase_order(p_purchase_order_id uuid, p_store_id uuid, p_idempotency_key uuid, p_items jsonb, p_note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 v_po public.purchase_orders%rowtype; v_store_org uuid; v_receipt_id uuid; v_receipt_dispatch_id uuid;
 v_dispatch_item public.purchase_order_dispatch_items%rowtype; v_line jsonb; v_lot jsonb;
 v_received numeric(14,3); v_accepted numeric(14,3); v_already numeric(14,3);
 v_lot_total numeric(14,3); v_lot_qty numeric(14,3);
 v_count integer:=0; v_batch_count integer:=0; v_grn_item_id uuid;
 v_batch_number text; v_manufactured_on date; v_expires_on date; v_line_dispatch_id uuid;
begin
 if (select auth.uid()) is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if p_idempotency_key is null then raise exception 'Idempotency key is required'; end if;
 if coalesce(jsonb_typeof(p_items),'')<>'array' or jsonb_array_length(p_items)=0 then raise exception 'Add received quantities'; end if;
 if (select count(*) from jsonb_array_elements(p_items)) <>
    (select count(distinct value->>'dispatch_item_id') from jsonb_array_elements(p_items))
 then raise exception 'Each dispatch line can appear only once in a GRN'; end if;

 select * into v_po from public.purchase_orders where id=p_purchase_order_id for update;
 if not found then raise exception 'Purchase order not found'; end if;
 select organization_id into v_store_org from public.stores where id=p_store_id and status not in ('suspended','archived');
 if v_store_org is distinct from v_po.buyer_organization_id then raise exception 'Receiving store must belong to the buying retailer organisation'; end if;
 if v_po.delivery_store_id is distinct from p_store_id then
  raise exception 'Receiving store must match the delivery store selected on the purchase order';
 end if;
 if not private.has_store_permission(p_store_id,'inventory.adjust') then raise exception 'Inventory inward permission required for this store' using errcode='42501'; end if;

 -- Validate every submitted dispatch line before replaying an idempotent receipt.
 -- Otherwise a retry containing one valid line plus a line from another dispatch
 -- could be accepted as a duplicate without validating the full request.
 for v_line in select value from jsonb_array_elements(p_items) loop
  if nullif(v_line->>'dispatch_item_id','') is null then
   raise exception 'Every GRN line must identify a dispatch item';
  end if;
  select di.dispatch_id into v_line_dispatch_id
  from public.purchase_order_dispatch_items di
  join public.purchase_order_dispatches d on d.id=di.dispatch_id
  where di.id=(v_line->>'dispatch_item_id')::uuid and d.purchase_order_id=v_po.id;
  if not found then raise exception 'Dispatch line not found for this purchase order'; end if;
  if v_receipt_dispatch_id is null then
   v_receipt_dispatch_id:=v_line_dispatch_id;
  elsif v_line_dispatch_id is distinct from v_receipt_dispatch_id then
   raise exception 'Create one GRN per supplier dispatch';
  end if;
 end loop;

 select id into v_receipt_id from public.purchase_goods_receipts
 where purchase_order_id=v_po.id and idempotency_key=p_idempotency_key;
 if v_receipt_id is not null then
  if not exists(
   select 1 from public.purchase_goods_receipts gr
   where gr.id=v_receipt_id and gr.store_id=p_store_id and gr.dispatch_id=v_receipt_dispatch_id
  ) then
   raise exception 'Idempotency key has already been used for a different store or dispatch';
  end if;
  return jsonb_build_object('goods_receipt_id',v_receipt_id,'duplicate_request',true);
 end if;
 if v_po.status not in ('dispatched','partially_dispatched','partially_received') then raise exception 'Supplier must dispatch goods before receiving'; end if;

 insert into public.purchase_goods_receipts(grn_number,purchase_order_id,dispatch_id,store_id,idempotency_key,note,received_by)
 values(private.next_lokli_document_number('GRN'),v_po.id,v_receipt_dispatch_id,p_store_id,p_idempotency_key,
 left(coalesce(p_note,''),500),(select auth.uid())) returning id into v_receipt_id;

 for v_line in
  select item.value
  from jsonb_array_elements(p_items) as item(value)
  join public.purchase_order_dispatch_items pdi
    on pdi.id=(item.value->>'dispatch_item_id')::uuid
  join public.purchase_order_items poi
    on poi.id=pdi.purchase_order_item_id
  order by (poi.sku_id), pdi.id
 loop
  select di.* into v_dispatch_item from public.purchase_order_dispatch_items di
  join public.purchase_order_dispatches d on d.id=di.dispatch_id
  where di.id=(v_line->>'dispatch_item_id')::uuid and d.purchase_order_id=v_po.id for update;
  if not found then raise exception 'Dispatch line not found for this purchase order'; end if;
  if v_dispatch_item.dispatch_id is distinct from v_receipt_dispatch_id then raise exception 'Create one GRN per supplier dispatch'; end if;

  v_received:=(v_line->>'quantity_received')::numeric;
  v_accepted:=(v_line->>'quantity_accepted')::numeric;
  if v_received is null or v_accepted is null or v_received<=0 or v_accepted<0 or v_accepted>v_received
    or v_received<>round(v_received,3) or v_accepted<>round(v_accepted,3) then
   raise exception 'Received and accepted quantities are invalid';
  end if;
  select coalesce(sum(ri.quantity_received),0) into v_already
  from public.purchase_goods_receipt_items ri where ri.dispatch_item_id=v_dispatch_item.id;
  if v_already+v_received>v_dispatch_item.quantity_dispatched then raise exception 'Received quantity exceeds dispatched quantity'; end if;

  if v_accepted>0 then
   if coalesce(jsonb_typeof(v_line->'lots'),'')<>'array' or jsonb_array_length(v_line->'lots')=0 then
    raise exception 'Add at least one batch / lot for accepted stock';
   end if;
   select coalesce(sum((value->>'quantity')::numeric),0) into v_lot_total
   from jsonb_array_elements(v_line->'lots');
   if v_lot_total<>v_accepted then raise exception 'The sum of lot quantities must exactly equal accepted quantity'; end if;
  elsif coalesce(jsonb_typeof(v_line->'lots'),'array')<>'array' or jsonb_array_length(coalesce(v_line->'lots','[]'::jsonb))>0 then
   raise exception 'Lots can only be entered for accepted stock';
  end if;

  insert into public.purchase_goods_receipt_items(goods_receipt_id,dispatch_item_id,purchase_order_item_id,sku_id,quantity_received,quantity_accepted,quantity_damaged)
  select v_receipt_id,v_dispatch_item.id,i.id,i.sku_id,v_received,v_accepted,v_received-v_accepted
  from public.purchase_order_items i where i.id=v_dispatch_item.purchase_order_item_id
  returning id into v_grn_item_id;

  if v_accepted>0 then
   for v_lot in select value from jsonb_array_elements(v_line->'lots') loop
    v_lot_qty:=(v_lot->>'quantity')::numeric;
    v_batch_number:=nullif(btrim(v_lot->>'batch_number'),'');
    v_manufactured_on:=nullif(v_lot->>'manufactured_on','')::date;
    v_expires_on:=nullif(v_lot->>'expires_on','')::date;
    if v_lot_qty is null or v_lot_qty<=0 or v_lot_qty<>round(v_lot_qty,3) then
     raise exception 'Each lot quantity must be positive with up to three decimal places';
    end if;
    if v_batch_number is null or length(v_batch_number)>80 then raise exception 'Every accepted lot needs a batch number (maximum 80 characters)'; end if;
    if v_manufactured_on is not null and v_expires_on is not null and v_expires_on<v_manufactured_on then
     raise exception 'Expiry date cannot be earlier than manufacturing date';
    end if;
    if v_expires_on is not null and v_expires_on<current_date then
     raise exception 'Already-expired lots cannot be accepted into saleable inventory; record them as damaged';
    end if;
    insert into public.inventory_batches(store_id,sku_id,goods_receipt_item_id,batch_number,manufactured_on,expires_on,quantity_received,remaining_quantity)
    select p_store_id,i.sku_id,v_grn_item_id,v_batch_number,v_manufactured_on,v_expires_on,v_lot_qty,v_lot_qty
    from public.purchase_order_items i where i.id=v_dispatch_item.purchase_order_item_id;
    v_batch_count:=v_batch_count+1;
   end loop;

   perform public.record_lokli_inventory_movement(p_store_id,
    (select sku_id from public.purchase_order_items where id=v_dispatch_item.purchase_order_item_id),
    'inward',v_accepted,'supplier_grn',v_receipt_id,
    'Supplier GRN '||(select grn_number from public.purchase_goods_receipts where id=v_receipt_id)||' against PO '||v_po.po_number);
  end if;
  v_count:=v_count+1;
 end loop;

 update public.purchase_orders po set
  status=case when not exists(select 1 from public.purchase_order_items i where i.purchase_order_id=po.id and
   coalesce((select sum(ri.quantity_received) from public.purchase_goods_receipt_items ri where ri.purchase_order_item_id=i.id),0)<i.ordered_quantity)
   then 'received' else 'partially_received' end,
  received_at=case when not exists(select 1 from public.purchase_order_items i where i.purchase_order_id=po.id and
   coalesce((select sum(ri.quantity_received) from public.purchase_goods_receipt_items ri where ri.purchase_order_item_id=i.id),0)<i.ordered_quantity)
   then coalesce(po.received_at,now()) else po.received_at end,
  updated_at=now() where po.id=v_po.id;
 return jsonb_build_object('goods_receipt_id',v_receipt_id,'lines_received',v_count,'batches_created',v_batch_count,
  'inventory_updated',true,'batch_tracking_enabled',true);
end;
$function$;

commit;
