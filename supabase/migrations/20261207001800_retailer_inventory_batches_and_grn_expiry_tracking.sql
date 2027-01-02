create table if not exists public.inventory_batches (
 id uuid primary key default gen_random_uuid(),
 store_id uuid not null references public.stores(id) on delete restrict,
 sku_id uuid not null references public.product_skus(id) on delete restrict,
 goods_receipt_item_id uuid not null references public.purchase_goods_receipt_items(id) on delete restrict,
 batch_number text not null,
 manufactured_on date,
 expires_on date,
 quantity_received numeric(14,3) not null check(quantity_received>0),
 remaining_quantity numeric(14,3) not null check(remaining_quantity>=0 and remaining_quantity<=quantity_received),
 created_at timestamptz not null default now(),
 constraint inventory_batches_dates_check check(manufactured_on is null or expires_on is null or expires_on>=manufactured_on),
 constraint inventory_batches_number_check check(length(btrim(batch_number)) between 1 and 80)
);
alter table public.inventory_batches drop constraint if exists inventory_batches_goods_receipt_item_id_key;
create index if not exists inventory_batches_grn_item_idx on public.inventory_batches(goods_receipt_item_id);
create index if not exists inventory_batches_store_expiry_idx on public.inventory_batches(store_id,expires_on) where remaining_quantity>0;
create index if not exists inventory_batches_sku_idx on public.inventory_batches(store_id,sku_id,created_at desc);
alter table public.inventory_batches enable row level security;
revoke all on public.inventory_batches from anon,authenticated;
grant select on public.inventory_batches to authenticated;
drop policy if exists inventory_batches_read_by_permission on public.inventory_batches;
create policy inventory_batches_read_by_permission on public.inventory_batches for select to authenticated using(private.has_store_permission(store_id,'inventory.read'));

create or replace function private.receive_lokli_purchase_order(
 p_purchase_order_id uuid,p_store_id uuid,p_idempotency_key uuid,p_items jsonb,p_note text default null
) returns jsonb language plpgsql security definer set search_path=''
as $function$
declare
 v_po public.purchase_orders%rowtype; v_store_org uuid; v_receipt_id uuid; v_receipt_dispatch_id uuid;
 v_dispatch_item public.purchase_order_dispatch_items%rowtype; v_line jsonb;
 v_received numeric(14,3); v_accepted numeric(14,3); v_already numeric(14,3);
 v_count integer:=0; v_grn_item_id uuid; v_lot jsonb;
 v_lot_quantity numeric(14,3); v_lot_total numeric(14,3);
 v_batch_number text; v_manufactured_on date; v_expires_on date;
begin
 if (select auth.uid()) is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if p_idempotency_key is null then raise exception 'Idempotency key is required'; end if;
 if coalesce(jsonb_typeof(p_items),'')<>'array' or jsonb_array_length(p_items)=0 then raise exception 'Add received quantities'; end if;
 select * into v_po from public.purchase_orders where id=p_purchase_order_id for update;
 if not found then raise exception 'Purchase order not found'; end if;
 select organization_id into v_store_org from public.stores where id=p_store_id and status not in ('suspended','archived');
 if v_store_org is distinct from v_po.buyer_organization_id then raise exception 'Receiving store must belong to the buying retailer organisation'; end if;
 if not private.has_store_permission(p_store_id,'inventory.adjust') then raise exception 'Inventory inward permission required for this store' using errcode='42501'; end if;
 if v_po.status not in ('dispatched','partially_dispatched','partially_received') then raise exception 'Supplier must dispatch goods before receiving'; end if;
 select id into v_receipt_id from public.purchase_goods_receipts where purchase_order_id=v_po.id and idempotency_key=p_idempotency_key;
 if v_receipt_id is not null then return jsonb_build_object('goods_receipt_id',v_receipt_id,'duplicate_request',true); end if;
 select di.dispatch_id into v_receipt_dispatch_id from public.purchase_order_dispatch_items di
 join public.purchase_order_dispatches d on d.id=di.dispatch_id
 where di.id=(p_items->0->>'dispatch_item_id')::uuid and d.purchase_order_id=v_po.id;
 if v_receipt_dispatch_id is null then raise exception 'Dispatch line not found for this purchase order'; end if;
 insert into public.purchase_goods_receipts(grn_number,purchase_order_id,dispatch_id,store_id,idempotency_key,note,received_by)
 values(private.next_lokli_document_number('GRN'),v_po.id,v_receipt_dispatch_id,p_store_id,p_idempotency_key,left(coalesce(p_note,''),500),(select auth.uid()))
 returning id into v_receipt_id;
 for v_line in select value from jsonb_array_elements(p_items) loop
  select di.* into v_dispatch_item from public.purchase_order_dispatch_items di
  join public.purchase_order_dispatches d on d.id=di.dispatch_id
  where di.id=(v_line->>'dispatch_item_id')::uuid and d.purchase_order_id=v_po.id for update;
  if not found then raise exception 'Dispatch line not found for this purchase order'; end if;
  if v_dispatch_item.dispatch_id is distinct from v_receipt_dispatch_id then raise exception 'Create one GRN per supplier dispatch'; end if;
  v_received:=(v_line->>'quantity_received')::numeric;
  v_accepted:=(v_line->>'quantity_accepted')::numeric;
  if v_received is null or v_accepted is null or v_received<=0 or v_accepted<0 or v_accepted>v_received
   or v_received<>round(v_received,3) or v_accepted<>round(v_accepted,3) then raise exception 'Received and accepted quantities are invalid'; end if;
  select coalesce(sum(ri.quantity_received),0) into v_already from public.purchase_goods_receipt_items ri where ri.dispatch_item_id=v_dispatch_item.id;
  if v_already+v_received>v_dispatch_item.quantity_dispatched then raise exception 'Received quantity exceeds dispatched quantity'; end if;
  insert into public.purchase_goods_receipt_items(goods_receipt_id,dispatch_item_id,purchase_order_item_id,sku_id,quantity_received,quantity_accepted,quantity_damaged)
  select v_receipt_id,v_dispatch_item.id,i.id,i.sku_id,v_received,v_accepted,v_received-v_accepted from public.purchase_order_items i
  where i.id=v_dispatch_item.purchase_order_item_id returning id into v_grn_item_id;
  if v_accepted>0 then
   if coalesce(jsonb_typeof(v_line->'lots'),'')<>'array' then
    raise exception 'Inventory batch lots must be supplied as an array';
   end if;
   if jsonb_array_length(v_line->'lots')=0 then
    raise exception 'At least one inventory batch lot is required for accepted stock';
   end if;
   select coalesce(sum((value->>'quantity')::numeric),0) into v_lot_total
   from jsonb_array_elements(v_line->'lots');
   if v_lot_total<>v_accepted then
    raise exception 'Inventory batch lot quantities must equal the accepted quantity';
   end if;
   for v_lot in select value from jsonb_array_elements(v_line->'lots') loop
    v_lot_quantity:=(v_lot->>'quantity')::numeric;
    v_batch_number:=nullif(btrim(v_lot->>'batch_number'),'');
    v_manufactured_on:=nullif(v_lot->>'manufactured_on','')::date;
    v_expires_on:=nullif(v_lot->>'expires_on','')::date;
    if v_lot_quantity is null or v_lot_quantity<=0 or v_lot_quantity<>round(v_lot_quantity,3) then
     raise exception 'Inventory batch lot quantity must be positive and use at most three decimals';
    end if;
    if v_batch_number is null or length(v_batch_number)>80 then
     raise exception 'Each accepted inventory batch needs a batch number of at most 80 characters';
    end if;
    if v_manufactured_on is not null and v_expires_on is not null and v_expires_on<v_manufactured_on then
     raise exception 'Expiry date cannot be earlier than manufacturing date';
    end if;
    insert into public.inventory_batches(store_id,sku_id,goods_receipt_item_id,batch_number,manufactured_on,expires_on,quantity_received,remaining_quantity)
    select p_store_id,i.sku_id,v_grn_item_id,v_batch_number,v_manufactured_on,v_expires_on,v_lot_quantity,v_lot_quantity
    from public.purchase_order_items i where i.id=v_dispatch_item.purchase_order_item_id;
   end loop;
   perform public.record_lokli_inventory_movement(p_store_id,(select sku_id from public.purchase_order_items where id=v_dispatch_item.purchase_order_item_id),
    'inward',v_accepted,'supplier_grn',v_receipt_id,
    'Supplier GRN '||(select grn_number from public.purchase_goods_receipts where id=v_receipt_id)||' against PO '||v_po.po_number);
  else
   if v_line ? 'lots' then
    if coalesce(jsonb_typeof(v_line->'lots'),'')<>'array' then
     raise exception 'Inventory batch lots must be supplied as an array';
    end if;
    if jsonb_array_length(v_line->'lots')>0 then
     raise exception 'Inventory batch lots are not allowed when accepted quantity is zero';
    end if;
   end if;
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
 return jsonb_build_object('goods_receipt_id',v_receipt_id,'lines_received',v_count,'inventory_updated',true,'batch_tracking_enabled',true);
end;
$function$;
revoke all on function private.receive_lokli_purchase_order(uuid,uuid,uuid,jsonb,text) from public,anon,authenticated;
grant execute on function private.receive_lokli_purchase_order(uuid,uuid,uuid,jsonb,text) to authenticated;
