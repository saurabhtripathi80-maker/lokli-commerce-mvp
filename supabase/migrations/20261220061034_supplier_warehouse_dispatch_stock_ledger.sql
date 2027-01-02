create table if not exists public.supplier_warehouse_stock_movements (
 id uuid primary key default gen_random_uuid(),
 supplier_organization_id uuid not null references public.organizations(id) on delete restrict,
 warehouse_id uuid references public.supplier_warehouses(id) on delete set null,
 stock_id uuid references public.supplier_warehouse_stock(id) on delete set null,
 sku_id uuid not null references public.product_skus(id) on delete restrict,
 purchase_order_id uuid not null references public.purchase_orders(id) on delete restrict,
 dispatch_item_id uuid not null references public.purchase_order_dispatch_items(id) on delete restrict,
 movement_type text not null check(movement_type in ('dispatch','untracked_dispatch','return_in','adjustment_in','adjustment_out')),
 direction text not null check(direction in ('in','out')),
 quantity numeric(14,3) not null check(quantity>0),
 note text,
 created_by uuid not null references auth.users(id),
 created_at timestamptz not null default now(),
 unique(dispatch_item_id,stock_id,movement_type)
);
create index if not exists supplier_warehouse_stock_movements_supplier_created_idx on public.supplier_warehouse_stock_movements(supplier_organization_id,created_at desc);
create index if not exists supplier_warehouse_stock_movements_sku_created_idx on public.supplier_warehouse_stock_movements(sku_id,created_at desc);
alter table public.supplier_warehouse_stock_movements enable row level security;
drop policy if exists supplier_warehouse_stock_movements_party_read on public.supplier_warehouse_stock_movements;
create policy supplier_warehouse_stock_movements_party_read on public.supplier_warehouse_stock_movements for select to authenticated
using(private.is_lokli_org_member(supplier_organization_id,'supplier') or private.has_platform_dispute_permission((select auth.uid()),'platform.read'));
revoke all on public.supplier_warehouse_stock_movements from anon,authenticated;
grant select on public.supplier_warehouse_stock_movements to authenticated;
create or replace function private.dispatch_lokli_purchase_order(
 p_purchase_order_id uuid,p_supplier_invoice_number text,p_supplier_invoice_date date,p_eway_bill_number text,
 p_transporter_name text,p_lr_number text,p_items jsonb,p_note text default null
) returns jsonb language plpgsql security definer set search_path=''
as $function$
declare
 v_po public.purchase_orders%rowtype;v_dispatch_id uuid;v_dispatch_number text;v_line jsonb;v_item public.purchase_order_items%rowtype;
 v_qty numeric(14,3);v_already numeric(14,3);v_count integer:=0;v_dispatch_item_id uuid;
 v_stock record;v_free numeric(14,3);v_take numeric(14,3);v_remaining numeric(14,3);
 v_stock_movement_lines integer:=0;v_untracked_quantity numeric(14,3):=0;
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
 returning id,dispatch_number into v_dispatch_id,v_dispatch_number;
 for v_line in select value from jsonb_array_elements(p_items) loop
  select * into v_item from public.purchase_order_items where id=(v_line->>'purchase_order_item_id')::uuid and purchase_order_id=v_po.id for update;
  if not found then raise exception 'Purchase order line not found'; end if;
  v_qty:=(v_line->>'quantity_dispatched')::numeric;
  if v_qty is null or v_qty<=0 or v_qty<>round(v_qty,3) then raise exception 'Dispatch quantity must be positive with up to three decimals'; end if;
  select coalesce(sum(di.quantity_dispatched),0) into v_already from public.purchase_order_dispatch_items di
   join public.purchase_order_dispatches d on d.id=di.dispatch_id where d.purchase_order_id=v_po.id and di.purchase_order_item_id=v_item.id;
  if v_already+v_qty>v_item.ordered_quantity then raise exception 'Dispatch quantity exceeds ordered balance'; end if;
  insert into public.purchase_order_dispatch_items(dispatch_id,purchase_order_item_id,quantity_dispatched)
  values(v_dispatch_id,v_item.id,v_qty) returning id into v_dispatch_item_id;
  v_remaining:=v_qty;
  for v_stock in
   select s.id,s.warehouse_id,s.available_quantity,s.reserved_quantity from public.supplier_warehouse_stock s
   join public.supplier_warehouses w on w.id=s.warehouse_id
   where s.supplier_organization_id=v_po.supplier_organization_id and s.sku_id=v_item.sku_id and w.is_active
    and s.available_quantity>s.reserved_quantity
   order by w.is_default desc,case when s.expires_on is not null and s.expires_on<current_date then 1 else 0 end,
    s.expires_on asc nulls last,s.updated_at,s.id for update of s
  loop
   exit when v_remaining<=0;
   v_free:=greatest(v_stock.available_quantity-v_stock.reserved_quantity,0);v_take:=least(v_free,v_remaining);
   if v_take>0 then
    update public.supplier_warehouse_stock set available_quantity=available_quantity-v_take,updated_by=(select auth.uid()),updated_at=now() where id=v_stock.id;
    insert into public.supplier_warehouse_stock_movements(supplier_organization_id,warehouse_id,stock_id,sku_id,purchase_order_id,dispatch_item_id,movement_type,direction,quantity,note,created_by)
    values(v_po.supplier_organization_id,v_stock.warehouse_id,v_stock.id,v_item.sku_id,v_po.id,v_dispatch_item_id,'dispatch','out',v_take,
     'Dispatch '||v_dispatch_number||' against PO '||v_po.po_number,(select auth.uid()));
    v_remaining:=v_remaining-v_take;v_stock_movement_lines:=v_stock_movement_lines+1;
   end if;
  end loop;
  if v_remaining>0 then
   insert into public.supplier_warehouse_stock_movements(supplier_organization_id,sku_id,purchase_order_id,dispatch_item_id,movement_type,direction,quantity,note,created_by)
   values(v_po.supplier_organization_id,v_item.sku_id,v_po.id,v_dispatch_item_id,'untracked_dispatch','out',v_remaining,
    'Untracked stock balance dispatched in test phase. Dispatch '||v_dispatch_number||' against PO '||v_po.po_number,(select auth.uid()));
   v_untracked_quantity:=v_untracked_quantity+v_remaining;
  end if;
  v_count:=v_count+1;
 end loop;
 update public.purchase_orders po set status=case
  when exists(select 1 from public.purchase_goods_receipt_items ri join public.purchase_goods_receipts gr on gr.id=ri.goods_receipt_id where gr.purchase_order_id=po.id)
   and exists(select 1 from public.purchase_order_items i where i.purchase_order_id=po.id and coalesce((select sum(di.quantity_dispatched) from public.purchase_order_dispatch_items di join public.purchase_order_dispatches d on d.id=di.dispatch_id where d.purchase_order_id=po.id and di.purchase_order_item_id=i.id),0)<i.ordered_quantity)
   then 'partially_received'
  when not exists(select 1 from public.purchase_order_items i where i.purchase_order_id=po.id and coalesce((select sum(di.quantity_dispatched) from public.purchase_order_dispatch_items di join public.purchase_order_dispatches d on d.id=di.dispatch_id where d.purchase_order_id=po.id and di.purchase_order_item_id=i.id),0)<i.ordered_quantity)
   then case when exists(select 1 from public.purchase_goods_receipt_items ri join public.purchase_goods_receipts gr on gr.id=ri.goods_receipt_id where gr.purchase_order_id=po.id) then 'partially_received' else 'dispatched' end
  else 'partially_dispatched' end,dispatched_at=coalesce(po.dispatched_at,now()),updated_at=now() where po.id=v_po.id;
 return jsonb_build_object('dispatch_id',v_dispatch_id,'dispatch_number',v_dispatch_number,'lines_dispatched',v_count,
  'stock_movement_lines',v_stock_movement_lines,'untracked_dispatch_quantity',v_untracked_quantity);
end;
$function$;
