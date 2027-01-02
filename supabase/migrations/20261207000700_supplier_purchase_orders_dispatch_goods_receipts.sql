
-- Indian-market supplier procurement: INR purchase orders, supplier dispatch and retailer GRN.
create sequence if not exists private.lokli_purchase_order_number_seq;
create sequence if not exists private.lokli_goods_receipt_number_seq;

alter table public.product_skus add column if not exists hsn_code text;
alter table public.product_skus add constraint product_skus_hsn_code_format
  check (hsn_code is null or hsn_code ~ '^[0-9]{4,8}$') not valid;

create table if not exists public.purchase_orders (
  id uuid primary key default gen_random_uuid(),
  po_number text not null unique,
  booking_id uuid not null unique references public.supplier_group_buy_bookings(id) on delete restrict,
  campaign_id uuid not null references public.supplier_group_buy_campaigns(id) on delete restrict,
  supplier_organization_id uuid not null references public.organizations(id) on delete restrict,
  buyer_organization_id uuid not null references public.organizations(id) on delete restrict,
  status text not null default 'pending_supplier_confirmation'
    check (status in ('pending_supplier_confirmation','confirmed','rejected','partially_dispatched','dispatched','partially_received','received')),
  supplier_name_snapshot text not null,
  supplier_legal_name_snapshot text,
  supplier_gstin_snapshot text,
  buyer_name_snapshot text not null,
  buyer_legal_name_snapshot text,
  buyer_gstin_snapshot text,
  currency_code text not null default 'INR' check (currency_code='INR'),
  subtotal_paise bigint not null default 0 check (subtotal_paise>=0),
  tax_total_paise bigint,
  grand_total_paise bigint,
  tax_status text not null default 'supplier_invoice_pending'
    check (tax_status in ('supplier_invoice_pending','invoice_recorded')),
  gst_note text not null default 'GST and final tax amount as per supplier tax invoice. PO value is before GST.',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  confirmed_at timestamptz,
  rejected_at timestamptz,
  dispatched_at timestamptz,
  received_at timestamptz
);

create table if not exists public.purchase_order_items (
  id uuid primary key default gen_random_uuid(),
  purchase_order_id uuid not null references public.purchase_orders(id) on delete restrict,
  sku_id uuid not null references public.product_skus(id) on delete restrict,
  product_name_snapshot text not null,
  sku_code_snapshot text not null,
  pack_size_snapshot text,
  hsn_code_snapshot text,
  gst_rate_snapshot numeric(5,2) not null default 0 check (gst_rate_snapshot between 0 and 100),
  ordered_quantity numeric(14,3) not null check (ordered_quantity>0),
  unit_price_paise bigint not null check (unit_price_paise>0),
  taxable_amount_paise bigint not null check (taxable_amount_paise>=0),
  created_at timestamptz not null default now(),
  unique(purchase_order_id,sku_id)
);

create table if not exists public.purchase_order_dispatches (
  id uuid primary key default gen_random_uuid(),
  purchase_order_id uuid not null references public.purchase_orders(id) on delete restrict,
  dispatch_number text not null unique,
  supplier_invoice_number text not null,
  supplier_invoice_date date not null,
  eway_bill_number text,
  transporter_name text,
  lr_number text,
  note text,
  dispatched_by uuid not null references auth.users(id),
  dispatched_at timestamptz not null default now(),
  unique(purchase_order_id,supplier_invoice_number),
  check (eway_bill_number is null or eway_bill_number ~ '^[0-9]{12}$')
);

create table if not exists public.purchase_order_dispatch_items (
  id uuid primary key default gen_random_uuid(),
  dispatch_id uuid not null references public.purchase_order_dispatches(id) on delete restrict,
  purchase_order_item_id uuid not null references public.purchase_order_items(id) on delete restrict,
  quantity_dispatched numeric(14,3) not null check (quantity_dispatched>0),
  created_at timestamptz not null default now(),
  unique(dispatch_id,purchase_order_item_id)
);

create table if not exists public.purchase_goods_receipts (
  id uuid primary key default gen_random_uuid(),
  grn_number text not null unique,
  purchase_order_id uuid not null references public.purchase_orders(id) on delete restrict,
  dispatch_id uuid not null references public.purchase_order_dispatches(id) on delete restrict,
  store_id uuid not null references public.stores(id) on delete restrict,
  idempotency_key uuid not null,
  note text,
  received_by uuid not null references auth.users(id),
  received_at timestamptz not null default now(),
  unique(purchase_order_id,idempotency_key)
);

create table if not exists public.purchase_goods_receipt_items (
  id uuid primary key default gen_random_uuid(),
  goods_receipt_id uuid not null references public.purchase_goods_receipts(id) on delete restrict,
  dispatch_item_id uuid not null references public.purchase_order_dispatch_items(id) on delete restrict,
  purchase_order_item_id uuid not null references public.purchase_order_items(id) on delete restrict,
  sku_id uuid not null references public.product_skus(id) on delete restrict,
  quantity_received numeric(14,3) not null check (quantity_received>0),
  quantity_accepted numeric(14,3) not null check (quantity_accepted>=0 and quantity_accepted<=quantity_received),
  quantity_damaged numeric(14,3) not null check (quantity_damaged>=0 and quantity_damaged=quantity_received-quantity_accepted),
  created_at timestamptz not null default now(),
  unique(goods_receipt_id,dispatch_item_id)
);

create index if not exists purchase_orders_supplier_status_idx on public.purchase_orders(supplier_organization_id,status,created_at desc);
create index if not exists purchase_orders_buyer_status_idx on public.purchase_orders(buyer_organization_id,status,created_at desc);
create index if not exists purchase_order_items_po_idx on public.purchase_order_items(purchase_order_id);
create index if not exists purchase_order_dispatches_po_idx on public.purchase_order_dispatches(purchase_order_id,dispatched_at desc);
create index if not exists purchase_goods_receipts_po_idx on public.purchase_goods_receipts(purchase_order_id,received_at desc);

alter table public.purchase_orders enable row level security;
alter table public.purchase_order_items enable row level security;
alter table public.purchase_order_dispatches enable row level security;
alter table public.purchase_order_dispatch_items enable row level security;
alter table public.purchase_goods_receipts enable row level security;
alter table public.purchase_goods_receipt_items enable row level security;

create or replace function private.can_read_lokli_purchase_order(p_purchase_order_id uuid)
returns boolean language plpgsql stable security definer set search_path=''
as $$
declare v_supplier uuid; v_buyer uuid;
begin
  if (select auth.uid()) is null then return false; end if;
  select supplier_organization_id,buyer_organization_id into v_supplier,v_buyer
  from public.purchase_orders where id=p_purchase_order_id;
  if not found then return false; end if;
  if private.is_lokli_org_member(v_supplier,'supplier') or private.is_lokli_org_member(v_buyer,'retailer') then return true; end if;
  return exists(select 1 from public.stores s where s.organization_id=v_buyer and private.has_store_permission(s.id,'inventory.read'));
end;
$$;
revoke all on function private.can_read_lokli_purchase_order(uuid) from public,anon;
grant execute on function private.can_read_lokli_purchase_order(uuid) to authenticated;

drop policy if exists purchase_orders_read_party on public.purchase_orders;
create policy purchase_orders_read_party on public.purchase_orders for select to authenticated
using (private.can_read_lokli_purchase_order(id));
drop policy if exists purchase_order_items_read_party on public.purchase_order_items;
create policy purchase_order_items_read_party on public.purchase_order_items for select to authenticated
using (private.can_read_lokli_purchase_order(purchase_order_id));
drop policy if exists purchase_order_dispatches_read_party on public.purchase_order_dispatches;
create policy purchase_order_dispatches_read_party on public.purchase_order_dispatches for select to authenticated
using (private.can_read_lokli_purchase_order(purchase_order_id));
drop policy if exists purchase_order_dispatch_items_read_party on public.purchase_order_dispatch_items;
create policy purchase_order_dispatch_items_read_party on public.purchase_order_dispatch_items for select to authenticated
using (exists(select 1 from public.purchase_order_dispatches d where d.id=dispatch_id and private.can_read_lokli_purchase_order(d.purchase_order_id)));
drop policy if exists purchase_goods_receipts_read_party on public.purchase_goods_receipts;
create policy purchase_goods_receipts_read_party on public.purchase_goods_receipts for select to authenticated
using (private.can_read_lokli_purchase_order(purchase_order_id));
drop policy if exists purchase_goods_receipt_items_read_party on public.purchase_goods_receipt_items;
create policy purchase_goods_receipt_items_read_party on public.purchase_goods_receipt_items for select to authenticated
using (exists(select 1 from public.purchase_goods_receipts r where r.id=goods_receipt_id and private.can_read_lokli_purchase_order(r.purchase_order_id)));

grant select on public.purchase_orders,public.purchase_order_items,public.purchase_order_dispatches,
  public.purchase_order_dispatch_items,public.purchase_goods_receipts,public.purchase_goods_receipt_items to authenticated;
revoke insert,update,delete on public.purchase_orders,public.purchase_order_items,public.purchase_order_dispatches,
  public.purchase_order_dispatch_items,public.purchase_goods_receipts,public.purchase_goods_receipt_items from anon,authenticated;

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
  else raise exception 'Unsupported document type'; end if;
  return 'LOK/'||p_kind||'/'||v_fy||'/'||lpad(v_seq::text,6,'0');
end;
$$;
revoke all on function private.next_lokli_document_number(text) from public,anon,authenticated;

create or replace function private.generate_lokli_purchase_orders_for_campaign(p_campaign_id uuid)
returns integer language plpgsql volatile security definer set search_path=''
as $$
declare v_campaign public.supplier_group_buy_campaigns%rowtype;
        v_booking record; v_po_id uuid; v_lines integer:=0; v_fy_subtotal bigint;
        v_supplier public.organizations%rowtype; v_buyer public.organizations%rowtype;
begin
  select * into v_campaign from public.supplier_group_buy_campaigns where id=p_campaign_id and status='completed';
  if not found then return 0; end if;
  select * into v_supplier from public.organizations where id=v_campaign.supplier_organization_id;
  for v_booking in
    select b.id,b.retailer_organization_id from public.supplier_group_buy_bookings b
    where b.campaign_id=p_campaign_id and b.status='booked'
      and exists(select 1 from public.supplier_group_buy_booking_items bi where bi.booking_id=b.id)
  loop
    select * into v_buyer from public.organizations where id=v_booking.retailer_organization_id;
    insert into public.purchase_orders(
      po_number,booking_id,campaign_id,supplier_organization_id,buyer_organization_id,
      supplier_name_snapshot,supplier_legal_name_snapshot,supplier_gstin_snapshot,
      buyer_name_snapshot,buyer_legal_name_snapshot,buyer_gstin_snapshot
    ) values(
      private.next_lokli_document_number('PO'),v_booking.id,p_campaign_id,v_campaign.supplier_organization_id,v_booking.retailer_organization_id,
      coalesce(v_supplier.name,v_campaign.supplier_name),v_supplier.legal_name,v_supplier.gstin,
      v_buyer.name,v_buyer.legal_name,v_buyer.gstin
    ) on conflict(booking_id) do nothing returning id into v_po_id;
    if v_po_id is not null then
      insert into public.purchase_order_items(
        purchase_order_id,sku_id,product_name_snapshot,sku_code_snapshot,pack_size_snapshot,hsn_code_snapshot,
        gst_rate_snapshot,ordered_quantity,unit_price_paise,taxable_amount_paise
      )
      select v_po_id,bi.sku_id,coalesce(p.title,'Product'),s.sku_code,s.pack_size_label,s.hsn_code,
        coalesce(s.gst_rate,0),sum(bi.quantity),bi.unit_price_paise,
        round(sum(bi.quantity)*bi.unit_price_paise)::bigint
      from public.supplier_group_buy_booking_items bi
      join public.supplier_group_buy_items ci on ci.id=bi.campaign_item_id
      join public.product_skus s on s.id=bi.sku_id
      join public.products p on p.id=s.product_id
      where bi.booking_id=v_booking.id
      group by bi.sku_id,p.title,s.sku_code,s.pack_size_label,s.hsn_code,s.gst_rate,bi.unit_price_paise;
      select coalesce(sum(taxable_amount_paise),0) into v_fy_subtotal from public.purchase_order_items where purchase_order_id=v_po_id;
      update public.purchase_orders set subtotal_paise=v_fy_subtotal,updated_at=now() where id=v_po_id;
      v_lines:=v_lines+1;
    end if;
  end loop;
  return v_lines;
end;
$$;
revoke all on function private.generate_lokli_purchase_orders_for_campaign(uuid) from public,anon,authenticated;

create or replace function private.on_lokli_supplier_campaign_completed()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
  if new.status='completed' and old.status is distinct from 'completed' then
    perform private.generate_lokli_purchase_orders_for_campaign(new.id);
  end if;
  return new;
end;
$$;
drop trigger if exists supplier_campaign_generate_purchase_orders on public.supplier_group_buy_campaigns;
create trigger supplier_campaign_generate_purchase_orders
after update of status on public.supplier_group_buy_campaigns
for each row execute function private.on_lokli_supplier_campaign_completed();

-- Backfill campaigns already completed before this procurement workflow was installed.
do $$
declare r record;
begin
  for r in select id from public.supplier_group_buy_campaigns where status='completed' loop
    perform private.generate_lokli_purchase_orders_for_campaign(r.id);
  end loop;
end $$;

create or replace function private.respond_lokli_purchase_order(p_purchase_order_id uuid,p_action text,p_note text default null)
returns jsonb language plpgsql volatile security definer set search_path=''
as $$
declare v_po public.purchase_orders%rowtype;
begin
  if (select auth.uid()) is null then raise exception 'Authentication required' using errcode='42501'; end if;
  select * into v_po from public.purchase_orders where id=p_purchase_order_id for update;
  if not found then raise exception 'Purchase order not found'; end if;
  if not private.is_lokli_org_member(v_po.supplier_organization_id,'supplier') then raise exception 'Supplier organisation access required' using errcode='42501'; end if;
  if p_action='confirm' and v_po.status='pending_supplier_confirmation' then
    update public.purchase_orders set status='confirmed',confirmed_at=now(),updated_at=now() where id=v_po.id;
  elsif p_action='reject' and v_po.status='pending_supplier_confirmation' then
    update public.purchase_orders set status='rejected',rejected_at=now(),updated_at=now() where id=v_po.id;
  else raise exception 'This purchase order cannot be changed with the requested action'; end if;
  return jsonb_build_object('purchase_order_id',v_po.id,'action',p_action,'note',left(coalesce(p_note,''),500));
end;
$$;
create or replace function public.respond_lokli_purchase_order(p_purchase_order_id uuid,p_action text,p_note text default null)
returns jsonb language sql volatile security invoker set search_path=''
as $$ select private.respond_lokli_purchase_order(p_purchase_order_id,p_action,p_note); $$;
revoke all on function private.respond_lokli_purchase_order(uuid,text,text) from public,anon,authenticated;
grant execute on function private.respond_lokli_purchase_order(uuid,text,text) to authenticated;
revoke all on function public.respond_lokli_purchase_order(uuid,text,text) from public,anon;
grant execute on function public.respond_lokli_purchase_order(uuid,text,text) to authenticated;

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
  if v_po.status not in ('confirmed','partially_dispatched') then raise exception 'Purchase order is not ready for dispatch'; end if;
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
    when not exists(select 1 from public.purchase_order_items i where i.purchase_order_id=po.id and
      coalesce((select sum(di.quantity_dispatched) from public.purchase_order_dispatch_items di join public.purchase_order_dispatches d on d.id=di.dispatch_id where d.purchase_order_id=po.id and di.purchase_order_item_id=i.id),0)<i.ordered_quantity)
    then 'dispatched' else 'partially_dispatched' end,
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

create or replace function private.receive_lokli_purchase_order(
  p_purchase_order_id uuid,p_store_id uuid,p_idempotency_key uuid,p_items jsonb,p_note text default null
) returns jsonb language plpgsql volatile security definer set search_path=''
as $$
declare v_po public.purchase_orders%rowtype; v_store_org uuid; v_receipt_id uuid; v_dispatch_item public.purchase_order_dispatch_items%rowtype;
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
  insert into public.purchase_goods_receipts(grn_number,purchase_order_id,dispatch_id,store_id,idempotency_key,note,received_by)
  values(private.next_lokli_document_number('GRN'),v_po.id,
    (select d.id from public.purchase_order_dispatches d where d.purchase_order_id=v_po.id order by d.dispatched_at desc limit 1),
    p_store_id,p_idempotency_key,left(coalesce(p_note,''),500),(select auth.uid()))
  returning id into v_receipt_id;
  for v_line in select value from jsonb_array_elements(p_items) loop
    select di.* into v_dispatch_item from public.purchase_order_dispatch_items di
    join public.purchase_order_dispatches d on d.id=di.dispatch_id
    where di.id=(v_line->>'dispatch_item_id')::uuid and d.purchase_order_id=v_po.id for update;
    if not found then raise exception 'Dispatch line not found for this purchase order'; end if;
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

grant execute on function private.respond_lokli_purchase_order(uuid,text,text) to authenticated;
grant execute on function private.dispatch_lokli_purchase_order(uuid,text,date,text,text,text,jsonb,text) to authenticated;
grant execute on function private.receive_lokli_purchase_order(uuid,uuid,uuid,jsonb,text) to authenticated;
