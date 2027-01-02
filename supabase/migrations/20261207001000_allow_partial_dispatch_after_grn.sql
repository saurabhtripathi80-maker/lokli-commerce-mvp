
create or replace function private.dispatch_lokli_purchase_order(
  p_purchase_order_id uuid,p_supplier_invoice_number text,p_supplier_invoice_date date,
  p_eway_bill_number text,p_transporter_name text,p_lr_number text,p_items jsonb,p_note text default null
) returns jsonb language plpgsql volatile security definer set search_path=''
as $$
declare v_po public.purchase_orders%rowtype; v_dispatch_id uuid; v_line jsonb;
        v_item public.purchase_order_items%rowtype; v_qty numeric(14,3); v_already numeric(14,3); v_count integer:=0;
begin
  if (select auth.uid()) is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if length(btrim(coalesce(p_supplier_invoice_number,'')))=0 or p_supplier_invoice_date is null then raise exception 'Supplier invoice number and date are required'; end if;
  if coalesce(jsonb_typeof(p_items),'')<>'array' or jsonb_array_length(p_items)=0 then raise exception 'Add at least one dispatch line'; end if;
  select * into v_po from public.purchase_orders where id=p_purchase_order_id for update;
  if not found then raise exception 'Purchase order not found'; end if;
  if not private.is_lokli_org_member(v_po.supplier_organization_id,'supplier') then raise exception 'Supplier organisation access required' using errcode='42501'; end if;
  if v_po.status not in ('confirmed','partially_dispatched','partially_received') then raise exception 'Purchase order is not ready for dispatch'; end if;
  if p_eway_bill_number is not null and p_eway_bill_number !~ '^[0-9]{12}$' then raise exception 'E-way bill number must be 12 digits'; end if;
  insert into public.purchase_order_dispatches(purchase_order_id,dispatch_number,supplier_invoice_number,supplier_invoice_date,eway_bill_number,transporter_name,lr_number,note,dispatched_by)
  values(v_po.id,private.next_lokli_document_number('DSP'),btrim(p_supplier_invoice_number),p_supplier_invoice_date,nullif(btrim(p_eway_bill_number),''),nullif(btrim(p_transporter_name),''),nullif(btrim(p_lr_number),''),left(coalesce(p_note,''),500),(select auth.uid()))
  returning id into v_dispatch_id;
  for v_line in select value from jsonb_array_elements(p_items) loop
    select * into v_item from public.purchase_order_items where id=(v_line->>'purchase_order_item_id')::uuid and purchase_order_id=v_po.id for update;
    if not found then raise exception 'Purchase order line not found'; end if;
    v_qty:=(v_line->>'quantity_dispatched')::numeric;
    if v_qty is null or v_qty<=0 or v_qty<>round(v_qty,3) then raise exception 'Dispatch quantity must be positive with up to three decimals'; end if;
    select coalesce(sum(di.quantity_dispatched),0) into v_already
    from public.purchase_order_dispatch_items di join public.purchase_order_dispatches d on d.id=di.dispatch_id
    where d.purchase_order_id=v_po.id and di.purchase_order_item_id=v_item.id;
    if v_already+v_qty>v_item.ordered_quantity then raise exception 'Dispatch quantity exceeds ordered balance'; end if;
    insert into public.purchase_order_dispatch_items(dispatch_id,purchase_order_item_id,quantity_dispatched)
    values(v_dispatch_id,v_item.id,v_qty);
    v_count:=v_count+1;
  end loop;
  update public.purchase_orders po set status=case
    when exists(select 1 from public.purchase_goods_receipt_items ri join public.purchase_goods_receipts gr on gr.id=ri.goods_receipt_id where gr.purchase_order_id=po.id)
      and exists(select 1 from public.purchase_order_items i where i.purchase_order_id=po.id and
        coalesce((select sum(di.quantity_dispatched) from public.purchase_order_dispatch_items di join public.purchase_order_dispatches d on d.id=di.dispatch_id where d.purchase_order_id=po.id and di.purchase_order_item_id=i.id),0)<i.ordered_quantity)
      then 'partially_received'
    when not exists(select 1 from public.purchase_order_items i where i.purchase_order_id=po.id and
      coalesce((select sum(di.quantity_dispatched) from public.purchase_order_dispatch_items di join public.purchase_order_dispatches d on d.id=di.dispatch_id where d.purchase_order_id=po.id and di.purchase_order_item_id=i.id),0)<i.ordered_quantity)
      then case when exists(select 1 from public.purchase_goods_receipt_items ri join public.purchase_goods_receipts gr on gr.id=ri.goods_receipt_id where gr.purchase_order_id=po.id) then 'partially_received' else 'dispatched' end
    else 'partially_dispatched' end,
    dispatched_at=coalesce(po.dispatched_at,now()),updated_at=now()
  where po.id=v_po.id;
  return jsonb_build_object('dispatch_id',v_dispatch_id,'dispatch_number',(select dispatch_number from public.purchase_order_dispatches where id=v_dispatch_id),'lines_dispatched',v_count);
end;
$$;
create or replace function public.dispatch_lokli_purchase_order(
  p_purchase_order_id uuid,p_supplier_invoice_number text,p_supplier_invoice_date date,
  p_eway_bill_number text,p_transporter_name text,p_lr_number text,p_items jsonb,p_note text default null
) returns jsonb language sql volatile security invoker set search_path=''
as $$ select private.dispatch_lokli_purchase_order(p_purchase_order_id,p_supplier_invoice_number,p_supplier_invoice_date,p_eway_bill_number,p_transporter_name,p_lr_number,p_items,p_note); $$;
revoke all on function private.dispatch_lokli_purchase_order(uuid,text,date,text,text,text,jsonb,text) from public,anon,authenticated;
grant execute on function private.dispatch_lokli_purchase_order(uuid,text,date,text,text,text,jsonb,text) to authenticated;
revoke all on function public.dispatch_lokli_purchase_order(uuid,text,date,text,text,text,jsonb,text) from public,anon;
grant execute on function public.dispatch_lokli_purchase_order(uuid,text,date,text,text,text,jsonb,text) to authenticated;
