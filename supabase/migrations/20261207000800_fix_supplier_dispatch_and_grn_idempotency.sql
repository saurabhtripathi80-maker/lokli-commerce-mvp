
create sequence if not exists private.lokli_dispatch_number_seq;
create or replace function private.next_lokli_document_number(p_kind text)
returns text language plpgsql volatile security definer set search_path=''
as $$
declare v_year integer:=extract(year from (now() at time zone 'Asia/Kolkata'))::integer;
        v_month integer:=extract(month from (now() at time zone 'Asia/Kolkata'))::integer;
        v_fy text; v_seq bigint;
begin
  v_fy:=case when v_month>=4 then v_year::text||'-'||right((v_year+1)::text,2)
             else (v_year-1)::text||'-'||right(v_year::text,2) end;
  if p_kind='PO' then v_seq:=nextval('private.lokli_purchase_order_number_seq');
  elsif p_kind='GRN' then v_seq:=nextval('private.lokli_goods_receipt_number_seq');
  elsif p_kind='DSP' then v_seq:=nextval('private.lokli_dispatch_number_seq');
  else raise exception 'Unsupported document type'; end if;
  return 'LOK/'||p_kind||'/'||v_fy||'/'||lpad(v_seq::text,6,'0');
end;
$$;
revoke all on function private.next_lokli_document_number(text) from public,anon,authenticated;

create or replace function private.receive_lokli_purchase_order(
  p_purchase_order_id uuid,p_store_id uuid,p_idempotency_key uuid,p_items jsonb,p_note text default null
) returns jsonb language plpgsql volatile security definer set search_path=''
as $$
declare v_po public.purchase_orders%rowtype; v_store_org uuid; v_receipt_id uuid; v_receipt_dispatch_id uuid;
        v_dispatch_item public.purchase_order_dispatch_items%rowtype;
        v_line jsonb; v_received numeric(14,3); v_accepted numeric(14,3); v_already numeric(14,3); v_count integer:=0;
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
  select di.dispatch_id into v_receipt_dispatch_id
  from public.purchase_order_dispatch_items di
  join public.purchase_order_dispatches d on d.id=di.dispatch_id
  where di.id=(p_items->0->>'dispatch_item_id')::uuid and d.purchase_order_id=v_po.id;
  if v_receipt_dispatch_id is null then raise exception 'Dispatch line not found for this purchase order'; end if;
  insert into public.purchase_goods_receipts(grn_number,purchase_order_id,dispatch_id,store_id,idempotency_key,note,received_by)
  values(private.next_lokli_document_number('GRN'),v_po.id,v_receipt_dispatch_id,
    p_store_id,p_idempotency_key,left(coalesce(p_note,''),500),(select auth.uid()))
  returning id into v_receipt_id;
  for v_line in select value from jsonb_array_elements(p_items) loop
    select di.* into v_dispatch_item from public.purchase_order_dispatch_items di
    join public.purchase_order_dispatches d on d.id=di.dispatch_id
    where di.id=(v_line->>'dispatch_item_id')::uuid and d.purchase_order_id=v_po.id for update;
    if not found then raise exception 'Dispatch line not found for this purchase order'; end if;
    if v_dispatch_item.dispatch_id is distinct from v_receipt_dispatch_id then raise exception 'Create one GRN per supplier dispatch'; end if;
    v_received:=(v_line->>'quantity_received')::numeric;
    v_accepted:=(v_line->>'quantity_accepted')::numeric;
    if v_received is null or v_accepted is null or v_received<=0 or v_accepted<0 or v_accepted>v_received or v_received<>round(v_received,3) or v_accepted<>round(v_accepted,3) then
      raise exception 'Received and accepted quantities are invalid'; end if;
    select coalesce(sum(ri.quantity_received),0) into v_already
    from public.purchase_goods_receipt_items ri
    where ri.dispatch_item_id=v_dispatch_item.id;
    if v_already+v_received>v_dispatch_item.quantity_dispatched then raise exception 'Received quantity exceeds dispatched quantity'; end if;
    insert into public.purchase_goods_receipt_items(goods_receipt_id,dispatch_item_id,purchase_order_item_id,sku_id,quantity_received,quantity_accepted,quantity_damaged)
    select v_receipt_id,v_dispatch_item.id,i.id,i.sku_id,v_received,v_accepted,v_received-v_accepted
    from public.purchase_order_items i where i.id=v_dispatch_item.purchase_order_item_id;
    if v_accepted>0 then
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
      coalesce((select sum(ri.quantity_received) from public.purchase_goods_receipt_items ri where ri.purchase_order_item_id=i.id),0)<i.ordered_quantity) then coalesce(po.received_at,now()) else po.received_at end,
    updated_at=now()
  where po.id=v_po.id;
  return jsonb_build_object('goods_receipt_id',v_receipt_id,'lines_received',v_count,'inventory_updated',true);
end;
$$;
create or replace function public.receive_lokli_purchase_order(
  p_purchase_order_id uuid,p_store_id uuid,p_idempotency_key uuid,p_items jsonb,p_note text default null
) returns jsonb language sql volatile security invoker set search_path=''
as $$ select private.receive_lokli_purchase_order(p_purchase_order_id,p_store_id,p_idempotency_key,p_items,p_note); $$;
revoke all on function private.receive_lokli_purchase_order(uuid,uuid,uuid,jsonb,text) from public,anon,authenticated;
grant execute on function private.receive_lokli_purchase_order(uuid,uuid,uuid,jsonb,text) to authenticated;
revoke all on function public.receive_lokli_purchase_order(uuid,uuid,uuid,jsonb,text) from public,anon;
grant execute on function public.receive_lokli_purchase_order(uuid,uuid,uuid,jsonb,text) to authenticated;
