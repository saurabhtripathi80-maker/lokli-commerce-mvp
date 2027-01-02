begin;

alter table public.purchase_orders
  alter column booking_id drop not null,
  alter column campaign_id drop not null,
  add column if not exists order_source text not null default 'supplier_group_buy',
  add column if not exists created_by uuid references auth.users(id) on delete restrict,
  add column if not exists expected_delivery_date date,
  add column if not exists buyer_note text,
  add column if not exists idempotency_key uuid;

alter table public.purchase_orders
  drop constraint if exists purchase_orders_order_source_check;
alter table public.purchase_orders
  add constraint purchase_orders_order_source_check
  check(order_source in ('supplier_group_buy','manual_reorder'));
create unique index if not exists purchase_orders_idempotency_key_unique
  on public.purchase_orders(idempotency_key) where idempotency_key is not null;

create or replace function public.list_lokli_supplier_directory(p_store_id uuid)
returns table(id uuid,name text,legal_name text,gstin text)
language plpgsql
stable
security definer
set search_path=''
as $$
begin
  if (select auth.uid()) is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if not private.has_store_permission(p_store_id,'inventory.adjust') then
    raise exception 'Purchasing permission required' using errcode='42501';
  end if;
  return query
    select o.id,o.name,o.legal_name,o.gstin
    from public.organizations o
    where o.organization_type='supplier' and o.status='active'
    order by o.name
    limit 250;
end;
$$;
revoke all on function public.list_lokli_supplier_directory(uuid) from public,anon;
grant execute on function public.list_lokli_supplier_directory(uuid) to authenticated;

create or replace function public.create_lokli_manual_purchase_order(
  p_store_id uuid,
  p_supplier_organization_id uuid,
  p_expected_delivery_date date,
  p_items jsonb,
  p_note text default null,
  p_idempotency_key uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
  v_user uuid := auth.uid();
  v_store public.stores%rowtype;
  v_buyer public.organizations%rowtype;
  v_supplier public.organizations%rowtype;
  v_po_id uuid := gen_random_uuid();
  v_po_number text;
  v_line jsonb;
  v_sku public.product_skus%rowtype;
  v_product public.products%rowtype;
  v_qty numeric(14,3);
  v_rate bigint;
  v_taxable bigint;
  v_subtotal bigint := 0;
  v_count integer := 0;
begin
  if v_user is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if p_idempotency_key is null then raise exception 'Idempotency key is required'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_idempotency_key::text,0));
  if exists(select 1 from public.purchase_orders where idempotency_key=p_idempotency_key) then
    return (select jsonb_build_object('purchase_order_id',id,'purchase_order_number',po_number,'already_created',true)
            from public.purchase_orders where idempotency_key=p_idempotency_key);
  end if;
  if not private.has_store_permission(p_store_id,'inventory.adjust') then
    raise exception 'Purchasing permission required' using errcode='42501';
  end if;
  select * into v_store from public.stores where id=p_store_id and status='active' for share;
  if not found then raise exception 'Active retailer store not found'; end if;
  select * into v_buyer from public.organizations where id=v_store.organization_id and organization_type='retailer' and status='active';
  if not found then raise exception 'Active retailer organisation not found'; end if;
  select * into v_supplier from public.organizations where id=p_supplier_organization_id and organization_type='supplier' and status='active';
  if not found then raise exception 'Choose an active supplier from the Lokli supplier directory'; end if;
  if p_expected_delivery_date is null or p_expected_delivery_date<(now() at time zone 'Asia/Kolkata')::date then
    raise exception 'Expected delivery date must be today or a future date';
  end if;
  if coalesce(jsonb_typeof(p_items),'')<>'array' or jsonb_array_length(p_items)=0 or jsonb_array_length(p_items)>100 then
    raise exception 'Add between 1 and 100 purchase order lines';
  end if;
  if exists(select 1 from jsonb_array_elements(p_items) as item(value) group by value->>'sku_id' having count(*)>1) then
    raise exception 'A SKU can appear only once in a purchase order. Combine its quantity into one line.';
  end if;

  v_po_number:=private.next_lokli_document_number('PO');
  insert into public.purchase_orders(
    id,po_number,booking_id,campaign_id,supplier_organization_id,buyer_organization_id,status,
    supplier_name_snapshot,supplier_legal_name_snapshot,supplier_gstin_snapshot,
    buyer_name_snapshot,buyer_legal_name_snapshot,buyer_gstin_snapshot,currency_code,subtotal_paise,
    tax_status,gst_note,order_source,created_by,expected_delivery_date,buyer_note,idempotency_key,
    delivery_store_id,delivery_store_name_snapshot,delivery_address_snapshot,delivery_locality_snapshot,
    delivery_city_snapshot,delivery_state_snapshot,delivery_postal_code_snapshot
  ) values (
    v_po_id,v_po_number,null,null,v_supplier.id,v_buyer.id,'pending_supplier_confirmation',
    v_supplier.name,v_supplier.legal_name,v_supplier.gstin,
    v_buyer.name,v_buyer.legal_name,v_buyer.gstin,'INR',0,
    'supplier_invoice_pending','PO value is before GST. Supplier tax invoice is authoritative for GST and final tax amount.',
    'manual_reorder',v_user,p_expected_delivery_date,left(coalesce(p_note,''),500),p_idempotency_key,
    v_store.id,v_store.name,concat_ws(', ',nullif(v_store.address_line1,''),nullif(v_store.address_line2,'')),
    v_store.locality,v_store.city,v_store.state,v_store.postal_code
  );

  for v_line in select value from jsonb_array_elements(p_items) loop
    v_qty:=nullif(v_line->>'quantity','')::numeric;
    v_rate:=nullif(v_line->>'unit_price_paise','')::bigint;
    if v_qty is null or v_qty<=0 or v_qty<>round(v_qty,3) or v_rate is null or v_rate<0 then
      raise exception 'Each line needs a positive quantity (up to 3 decimals) and a non-negative unit price in paise';
    end if;
    select * into v_sku from public.product_skus where id=(v_line->>'sku_id')::uuid and status='active';
    if not found then raise exception 'An invoice line references an inactive or missing SKU'; end if;
    select * into v_product from public.products where id=v_sku.product_id and status='active';
    if not found then raise exception 'An invoice line references an inactive product'; end if;
    if not exists(
      select 1 from public.retailer_assortments a
      where a.retailer_organization_id=v_buyer.id and a.sku_id=v_sku.id and a.status='active'
    ) then raise exception 'A selected SKU is not part of this retailer organisation assortment'; end if;
    v_taxable:=round(v_qty*v_rate)::bigint;
    insert into public.purchase_order_items(
      purchase_order_id,sku_id,product_name_snapshot,sku_code_snapshot,pack_size_snapshot,
      hsn_code_snapshot,gst_rate_snapshot,ordered_quantity,unit_price_paise,taxable_amount_paise
    ) values(
      v_po_id,v_sku.id,v_product.title,v_sku.sku_code,v_sku.pack_size_label,
      v_sku.hsn_code,v_sku.gst_rate,v_qty,v_rate,v_taxable
    );
    v_subtotal:=v_subtotal+v_taxable;
    v_count:=v_count+1;
  end loop;

  update public.purchase_orders set subtotal_paise=v_subtotal,updated_at=now() where id=v_po_id;
  return jsonb_build_object('purchase_order_id',v_po_id,'purchase_order_number',v_po_number,
    'status','pending_supplier_confirmation','line_count',v_count,'subtotal_paise',v_subtotal);
end;
$$;
revoke all on function public.create_lokli_manual_purchase_order(uuid,uuid,date,jsonb,text,uuid) from public,anon;
grant execute on function public.create_lokli_manual_purchase_order(uuid,uuid,date,jsonb,text,uuid) to authenticated;

commit;