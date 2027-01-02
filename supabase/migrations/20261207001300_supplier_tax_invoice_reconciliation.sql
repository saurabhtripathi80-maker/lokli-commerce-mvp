create table if not exists public.purchase_supplier_invoices (
  id uuid primary key default gen_random_uuid(),
  dispatch_id uuid not null unique references public.purchase_order_dispatches(id) on delete restrict,
  purchase_order_id uuid not null references public.purchase_orders(id) on delete restrict,
  invoice_number text not null,
  invoice_date date not null,
  supplier_gstin text,
  buyer_gstin text,
  place_of_supply_state_code text,
  taxable_amount_paise bigint not null check (taxable_amount_paise >= 0),
  cgst_paise bigint not null default 0 check (cgst_paise >= 0),
  sgst_paise bigint not null default 0 check (sgst_paise >= 0),
  igst_paise bigint not null default 0 check (igst_paise >= 0),
  cess_paise bigint not null default 0 check (cess_paise >= 0),
  round_off_paise bigint not null default 0 check (round_off_paise between -10000 and 10000),
  invoice_total_paise bigint not null check (invoice_total_paise >= 0),
  reconciliation_flags text[] not null default '{}',
  reconciliation_status text not null default 'pending_review'
    check (reconciliation_status in ('pending_review','matched','accepted_with_variance','disputed')),
  review_note text,
  submitted_by uuid not null references auth.users(id),
  submitted_at timestamptz not null default now(),
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint purchase_supplier_invoice_total_check check (
    invoice_total_paise = taxable_amount_paise + cgst_paise + sgst_paise + igst_paise + cess_paise + round_off_paise
  ),
  constraint purchase_supplier_invoice_tax_split_check check (
    (cgst_paise = 0 and sgst_paise = 0) or (cgst_paise > 0 and sgst_paise > 0)
  ),
  constraint purchase_supplier_invoice_tax_mode_check check (
    not (igst_paise > 0 and (cgst_paise > 0 or sgst_paise > 0))
  ),
  constraint purchase_supplier_invoice_gstin_check check (
    (supplier_gstin is null or supplier_gstin ~ '^[0-9]{2}[A-Z0-9]{13}$')
    and (buyer_gstin is null or buyer_gstin ~ '^[0-9]{2}[A-Z0-9]{13}$')
  ),
  constraint purchase_supplier_invoice_state_code_check check (
    place_of_supply_state_code is null or place_of_supply_state_code ~ '^[0-9]{2}$'
  )
);

create table if not exists public.purchase_supplier_invoice_items (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.purchase_supplier_invoices(id) on delete restrict,
  dispatch_item_id uuid not null references public.purchase_order_dispatch_items(id) on delete restrict,
  purchase_order_item_id uuid not null references public.purchase_order_items(id) on delete restrict,
  sku_id uuid not null references public.product_skus(id) on delete restrict,
  hsn_code_snapshot text,
  invoiced_quantity numeric(14,3) not null check (invoiced_quantity > 0 and invoiced_quantity = round(invoiced_quantity,3)),
  unit_rate_paise bigint not null check (unit_rate_paise >= 0),
  taxable_amount_paise bigint not null check (taxable_amount_paise >= 0),
  gst_rate numeric(5,2) not null check (gst_rate between 0 and 100),
  cgst_paise bigint not null default 0 check (cgst_paise >= 0),
  sgst_paise bigint not null default 0 check (sgst_paise >= 0),
  igst_paise bigint not null default 0 check (igst_paise >= 0),
  cess_paise bigint not null default 0 check (cess_paise >= 0),
  line_total_paise bigint not null check (line_total_paise >= 0),
  created_at timestamptz not null default now(),
  unique(invoice_id,dispatch_item_id),
  constraint purchase_supplier_invoice_item_total_check check (
    line_total_paise = taxable_amount_paise + cgst_paise + sgst_paise + igst_paise + cess_paise
  ),
  constraint purchase_supplier_invoice_item_tax_split_check check (
    (cgst_paise = 0 and sgst_paise = 0) or (cgst_paise > 0 and sgst_paise > 0)
  ),
  constraint purchase_supplier_invoice_item_tax_mode_check check (
    not (igst_paise > 0 and (cgst_paise > 0 or sgst_paise > 0))
  )
);

create index if not exists purchase_supplier_invoices_po_idx on public.purchase_supplier_invoices(purchase_order_id,submitted_at desc);
create index if not exists purchase_supplier_invoice_items_po_line_idx on public.purchase_supplier_invoice_items(purchase_order_item_id);

alter table public.purchase_supplier_invoices enable row level security;
alter table public.purchase_supplier_invoice_items enable row level security;
drop policy if exists purchase_supplier_invoices_read_party on public.purchase_supplier_invoices;
create policy purchase_supplier_invoices_read_party on public.purchase_supplier_invoices
for select to authenticated using (private.can_read_lokli_purchase_order(purchase_order_id));
drop policy if exists purchase_supplier_invoice_items_read_party on public.purchase_supplier_invoice_items;
create policy purchase_supplier_invoice_items_read_party on public.purchase_supplier_invoice_items
for select to authenticated using (
  exists(select 1 from public.purchase_supplier_invoices i
    where i.id=purchase_supplier_invoice_items.invoice_id
      and private.can_read_lokli_purchase_order(i.purchase_order_id))
);
revoke all on public.purchase_supplier_invoices,public.purchase_supplier_invoice_items from anon,authenticated;
grant select on public.purchase_supplier_invoices,public.purchase_supplier_invoice_items to authenticated;

create or replace function private.submit_lokli_supplier_tax_invoice(
  p_dispatch_id uuid,p_supplier_gstin text,p_buyer_gstin text,p_place_of_supply_state_code text,
  p_round_off_paise bigint,p_items jsonb
) returns jsonb language plpgsql volatile security definer set search_path=''
as $$
declare
  v_dispatch public.purchase_order_dispatches%rowtype;
  v_po public.purchase_orders%rowtype;
  v_invoice_id uuid;
  v_line jsonb;
  v_di public.purchase_order_dispatch_items%rowtype;
  v_poi public.purchase_order_items%rowtype;
  v_qty numeric(14,3);
  v_taxable bigint;
  v_cgst bigint;
  v_sgst bigint;
  v_igst bigint;
  v_cess bigint;
  v_total bigint;
  v_rate bigint;
  v_gst numeric(5,2);
  v_taxable_sum bigint:=0;
  v_cgst_sum bigint:=0;
  v_sgst_sum bigint:=0;
  v_igst_sum bigint:=0;
  v_cess_sum bigint:=0;
  v_total_sum bigint:=0;
  v_count integer:=0;
  v_flags text[]:='{}';
  v_sgstin text;
  v_bgstin text;
begin
  if (select auth.uid()) is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if coalesce(jsonb_typeof(p_items),'')<>'array' or jsonb_array_length(p_items)=0 then raise exception 'Invoice must contain at least one item'; end if;
  select * into v_dispatch from public.purchase_order_dispatches where id=p_dispatch_id for update;
  if not found then raise exception 'Dispatch not found'; end if;
  select * into v_po from public.purchase_orders where id=v_dispatch.purchase_order_id for update;
  if not private.is_lokli_org_member(v_po.supplier_organization_id,'supplier') then
    raise exception 'Supplier organisation access required' using errcode='42501';
  end if;
  if exists(select 1 from public.purchase_supplier_invoices where dispatch_id=v_dispatch.id) then
    raise exception 'A tax invoice has already been submitted for this dispatch';
  end if;
  v_sgstin:=nullif(upper(btrim(coalesce(p_supplier_gstin,''))),'');
  v_bgstin:=nullif(upper(btrim(coalesce(p_buyer_gstin,''))),'');
  if v_sgstin is not null and v_sgstin !~ '^[0-9]{2}[A-Z0-9]{13}$' then raise exception 'Supplier GSTIN format is invalid'; end if;
  if v_bgstin is not null and v_bgstin !~ '^[0-9]{2}[A-Z0-9]{13}$' then raise exception 'Buyer GSTIN format is invalid'; end if;
  if p_place_of_supply_state_code is not null and p_place_of_supply_state_code !~ '^[0-9]{2}$' then raise exception 'Place of supply must be a two-digit GST state code'; end if;

  if v_sgstin is distinct from v_po.supplier_gstin_snapshot then v_flags:=array_append(v_flags,'supplier_gstin_differs_from_po'); end if;
  if v_bgstin is distinct from v_po.buyer_gstin_snapshot then v_flags:=array_append(v_flags,'buyer_gstin_differs_from_po'); end if;

  insert into public.purchase_supplier_invoices(
    dispatch_id,purchase_order_id,invoice_number,invoice_date,supplier_gstin,buyer_gstin,
    place_of_supply_state_code,taxable_amount_paise,cgst_paise,sgst_paise,igst_paise,cess_paise,
    round_off_paise,invoice_total_paise,reconciliation_flags,submitted_by
  ) values (
    v_dispatch.id,v_po.id,v_dispatch.supplier_invoice_number,v_dispatch.supplier_invoice_date,
    v_sgstin,v_bgstin,nullif(p_place_of_supply_state_code,''),
    0,0,0,0,0,coalesce(p_round_off_paise,0),0,v_flags,(select auth.uid())
  ) returning id into v_invoice_id;

  for v_line in select value from jsonb_array_elements(p_items) loop
    select * into v_di from public.purchase_order_dispatch_items
      where id=(v_line->>'dispatch_item_id')::uuid and dispatch_id=v_dispatch.id for update;
    if not found then raise exception 'Invoice line does not belong to this dispatch'; end if;
    select * into v_poi from public.purchase_order_items where id=v_di.purchase_order_item_id and purchase_order_id=v_po.id;
    v_qty:=(v_line->>'invoiced_quantity')::numeric;
    v_rate:=coalesce((v_line->>'unit_rate_paise')::bigint,0);
    v_taxable:=coalesce((v_line->>'taxable_amount_paise')::bigint,0);
    v_gst:=coalesce((v_line->>'gst_rate')::numeric,0);
    v_cgst:=coalesce((v_line->>'cgst_paise')::bigint,0);
    v_sgst:=coalesce((v_line->>'sgst_paise')::bigint,0);
    v_igst:=coalesce((v_line->>'igst_paise')::bigint,0);
    v_cess:=coalesce((v_line->>'cess_paise')::bigint,0);
    v_total:=coalesce((v_line->>'line_total_paise')::bigint,0);
    if v_qty is null or v_qty<=0 or v_qty>v_di.quantity_dispatched or v_qty<>round(v_qty,3) then raise exception 'Invoice quantity must be positive and cannot exceed dispatched quantity'; end if;
    if v_rate<0 or v_taxable<0 or v_gst<0 or v_gst>100 or v_cgst<0 or v_sgst<0 or v_igst<0 or v_cess<0 then raise exception 'Invoice line values are invalid'; end if;
    if v_total<>v_taxable+v_cgst+v_sgst+v_igst+v_cess then raise exception 'Line total must equal taxable value plus actual invoice taxes'; end if;
    if (v_cgst=0)<>(v_sgst=0) or (v_igst>0 and (v_cgst>0 or v_sgst>0)) then raise exception 'Use either CGST+SGST or IGST for each invoice line'; end if;
    if exists(select 1 from public.purchase_supplier_invoice_items where invoice_id=v_invoice_id and dispatch_item_id=v_di.id) then raise exception 'Duplicate invoice line'; end if;
    if v_rate<>v_poi.unit_price_paise or v_taxable<>round(v_qty*v_rate)::bigint then
      v_flags:=array_append(v_flags,'price_or_taxable_value_differs_from_po:'||v_poi.id::text);
    end if;
    if v_gst<>v_poi.gst_rate_snapshot then v_flags:=array_append(v_flags,'gst_rate_differs_from_po:'||v_poi.id::text); end if;
    insert into public.purchase_supplier_invoice_items(
      invoice_id,dispatch_item_id,purchase_order_item_id,sku_id,hsn_code_snapshot,
      invoiced_quantity,unit_rate_paise,taxable_amount_paise,gst_rate,
      cgst_paise,sgst_paise,igst_paise,cess_paise,line_total_paise
    ) values (
      v_invoice_id,v_di.id,v_poi.id,v_poi.sku_id,v_poi.hsn_code_snapshot,
      v_qty,v_rate,v_taxable,v_gst,v_cgst,v_sgst,v_igst,v_cess,v_total
    );
    v_taxable_sum:=v_taxable_sum+v_taxable; v_cgst_sum:=v_cgst_sum+v_cgst;
    v_sgst_sum:=v_sgst_sum+v_sgst; v_igst_sum:=v_igst_sum+v_igst;
    v_cess_sum:=v_cess_sum+v_cess; v_total_sum:=v_total_sum+v_total; v_count:=v_count+1;
  end loop;

  if v_count<>(select count(*) from public.purchase_order_dispatch_items where dispatch_id=v_dispatch.id) then
    raise exception 'Invoice must include every item in this dispatch';
  end if;
  update public.purchase_supplier_invoices set
    taxable_amount_paise=v_taxable_sum,cgst_paise=v_cgst_sum,sgst_paise=v_sgst_sum,
    igst_paise=v_igst_sum,cess_paise=v_cess_sum,
    invoice_total_paise=v_total_sum+coalesce(p_round_off_paise,0),
    reconciliation_flags=v_flags
  where id=v_invoice_id;
  return jsonb_build_object('invoice_id',v_invoice_id,'invoice_total_paise',v_total_sum+coalesce(p_round_off_paise,0),'reconciliation_flags',to_jsonb(v_flags));
end;
$$;

create or replace function public.submit_lokli_supplier_tax_invoice(
  p_dispatch_id uuid,p_supplier_gstin text,p_buyer_gstin text,p_place_of_supply_state_code text,
  p_round_off_paise bigint,p_items jsonb
) returns jsonb language sql volatile security invoker set search_path=''
as $$ select private.submit_lokli_supplier_tax_invoice(p_dispatch_id,p_supplier_gstin,p_buyer_gstin,p_place_of_supply_state_code,p_round_off_paise,p_items); $$;
revoke all on function private.submit_lokli_supplier_tax_invoice(uuid,text,text,text,bigint,jsonb) from public,anon,authenticated;
grant execute on function private.submit_lokli_supplier_tax_invoice(uuid,text,text,text,bigint,jsonb) to authenticated;
revoke all on function public.submit_lokli_supplier_tax_invoice(uuid,text,text,text,bigint,jsonb) from public,anon;
grant execute on function public.submit_lokli_supplier_tax_invoice(uuid,text,text,text,bigint,jsonb) to authenticated;

create or replace function private.review_lokli_supplier_tax_invoice(p_invoice_id uuid,p_action text,p_note text default null)
returns jsonb language plpgsql volatile security definer set search_path=''
as $$
declare v_invoice public.purchase_supplier_invoices%rowtype; v_po public.purchase_orders%rowtype; v_flags text[]; v_item record;
begin
  if (select auth.uid()) is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if p_action not in ('accept','dispute') then raise exception 'Review action must be accept or dispute'; end if;
  select * into v_invoice from public.purchase_supplier_invoices where id=p_invoice_id for update;
  if not found then raise exception 'Supplier invoice not found'; end if;
  select * into v_po from public.purchase_orders where id=v_invoice.purchase_order_id for update;
  if not private.is_lokli_org_member(v_po.buyer_organization_id,'retailer') then
    raise exception 'Buying retailer organisation access required' using errcode='42501';
  end if;
  if v_invoice.reconciliation_status<>'pending_review' then raise exception 'This supplier invoice has already been reviewed'; end if;
  v_flags:=v_invoice.reconciliation_flags;
  for v_item in
    select ii.purchase_order_item_id,ii.invoiced_quantity,
      coalesce(sum(ri.quantity_accepted),0) accepted_quantity,
      coalesce(sum(ri.quantity_received),0) received_quantity
    from public.purchase_supplier_invoice_items ii
    left join public.purchase_goods_receipt_items ri on ri.purchase_order_item_id=ii.purchase_order_item_id
      and ri.goods_receipt_id in (select id from public.purchase_goods_receipts where purchase_order_id=v_po.id)
    where ii.invoice_id=v_invoice.id
    group by ii.purchase_order_item_id,ii.invoiced_quantity
  loop
    if v_item.accepted_quantity < v_item.invoiced_quantity then
      v_flags:=array_append(v_flags,'invoice_quantity_exceeds_accepted_grn:'||v_item.purchase_order_item_id::text);
    end if;
  end loop;
  update public.purchase_supplier_invoices set
    reconciliation_flags=v_flags,
    reconciliation_status=case when p_action='dispute' then 'disputed'
      when cardinality(v_flags)>0 then 'accepted_with_variance' else 'matched' end,
    review_note=left(coalesce(p_note,''),1000),
    reviewed_by=(select auth.uid()),reviewed_at=now()
  where id=v_invoice.id;
  return jsonb_build_object('invoice_id',v_invoice.id,'status',
    case when p_action='dispute' then 'disputed' when cardinality(v_flags)>0 then 'accepted_with_variance' else 'matched' end,
    'reconciliation_flags',to_jsonb(v_flags));
end;
$$;
create or replace function public.review_lokli_supplier_tax_invoice(p_invoice_id uuid,p_action text,p_note text default null)
returns jsonb language sql volatile security invoker set search_path=''
as $$ select private.review_lokli_supplier_tax_invoice(p_invoice_id,p_action,p_note); $$;
revoke all on function private.review_lokli_supplier_tax_invoice(uuid,text,text) from public,anon,authenticated;
grant execute on function private.review_lokli_supplier_tax_invoice(uuid,text,text) to authenticated;
revoke all on function public.review_lokli_supplier_tax_invoice(uuid,text,text) from public,anon;
grant execute on function public.review_lokli_supplier_tax_invoice(uuid,text,text) to authenticated;

comment on table public.purchase_supplier_invoices is 'Supplier-issued GST tax invoice snapshots and retailer reconciliation status; no payment posting.';
comment on table public.purchase_supplier_invoice_items is 'Supplier invoice line snapshots with actual tax amounts; no tax is inferred by Lokli.';
