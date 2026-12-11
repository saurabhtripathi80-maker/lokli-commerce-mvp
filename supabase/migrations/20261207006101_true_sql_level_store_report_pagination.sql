-- True database-level pagination for store report rows. Only the requested page is aggregated.
CREATE OR REPLACE FUNCTION public.get_lokli_store_report_page(p_store_id uuid, p_report_key text, p_from_date date DEFAULT NULL::date, p_to_date date DEFAULT NULL::date, p_offset integer DEFAULT 0, p_limit integer DEFAULT 100)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 v_from date:=coalesce(p_from_date,(now() at time zone 'Asia/Kolkata')::date-29);
 v_to date:=coalesce(p_to_date,(now() at time zone 'Asia/Kolkata')::date);
 v_start timestamptz;v_end timestamptz;v_org uuid;v_total bigint:=0;v_rows jsonb:='[]'::jsonb;
begin
 if auth.uid() is null or not private.has_store_permission(p_store_id,'reports.read') then raise exception 'Reports permission required for this store'; end if;
 if v_from>v_to or v_to-v_from>366 then raise exception 'Invalid report date range'; end if;
 if p_offset<0 or p_limit<1 or p_limit>200 then raise exception 'Invalid report page'; end if;
 select organization_id into v_org from public.stores where id=p_store_id and status='active';
 if v_org is null then raise exception 'Active store not found'; end if;
 v_start:=v_from::timestamp at time zone 'Asia/Kolkata';v_end:=(v_to+1)::timestamp at time zone 'Asia/Kolkata';

 if p_report_key='sales_ledger' then
  select count(*) into v_total from public.pos_sales s where s.store_id=p_store_id and s.created_at>=v_start and s.created_at<v_end;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc),'[]'::jsonb) into v_rows from (
   select s.sale_number as bill_number,s.created_at as date,s.status,s.source_order_number as source_order,
    s.item_subtotal_paise as subtotal_paise,s.discount_total_paise as discount_paise,s.tax_total_paise as tax_paise,
    s.delivery_fee_paise,s.grand_total_paise as total_paise,s.created_at
   from public.pos_sales s where s.store_id=p_store_id and s.created_at>=v_start and s.created_at<v_end
   order by s.created_at desc,s.id desc offset p_offset limit p_limit) x;
 elsif p_report_key='payment_ledger' then
  select count(*) into v_total from public.pos_payments p where p.store_id=p_store_id and p.created_at>=v_start and p.created_at<v_end;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc),'[]'::jsonb) into v_rows from (
   select p.created_at as date,s.sale_number as bill_number,p.payment_method as method,p.amount_paise,p.reference_note as reference,p.created_at
   from public.pos_payments p left join public.pos_sales s on s.id=p.sale_id and s.store_id=p.store_id
   where p.store_id=p_store_id and p.created_at>=v_start and p.created_at<v_end
   order by p.created_at desc,p.id desc offset p_offset limit p_limit) x;
 elsif p_report_key='refund_ledger' then
  select count(*) into v_total from public.pos_payment_refunds r where r.store_id=p_store_id and r.created_at>=v_start and r.created_at<v_end;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc),'[]'::jsonb) into v_rows from (
   select r.created_at as date,s.sale_number as bill_number,r.refund_method as method,r.amount_paise,r.reason,r.reference_note as reference,r.created_at
   from public.pos_payment_refunds r left join public.pos_sales s on s.id=r.sale_id and s.store_id=r.store_id
   where r.store_id=p_store_id and r.created_at>=v_start and r.created_at<v_end
   order by r.created_at desc,r.id desc offset p_offset limit p_limit) x;
 elsif p_report_key='stock_register' then
  select count(*) into v_total from public.store_product_offers o where o.store_id=p_store_id and o.available_for_sale=true and o.status='active';
  select coalesce(jsonb_agg(to_jsonb(x) order by x.product,x.sku),'[]'::jsonb) into v_rows from (
   select pr.title as product,pr.brand_name as brand,sk.sku_code as sku,sk.barcode,sk.hsn_code as hsn,sk.quantity_unit as unit,
    coalesce(i.on_hand_quantity,0) as on_hand,coalesce(i.reserved_quantity,0) as reserved,
    coalesce(i.on_hand_quantity-i.reserved_quantity,0) as available,coalesce(i.reorder_level,0) as reorder_level
   from public.store_product_offers o join public.product_skus sk on sk.id=o.sku_id join public.products pr on pr.id=sk.product_id
   left join public.store_inventory i on i.store_id=o.store_id and i.sku_id=o.sku_id
   where o.store_id=p_store_id and o.available_for_sale=true and o.status='active'
   order by pr.title,sk.sku_code offset p_offset limit p_limit) x;
 elsif p_report_key='stock_movements' then
  select count(*) into v_total from public.inventory_movements m where m.store_id=p_store_id and m.created_at>=v_start and m.created_at<v_end;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc),'[]'::jsonb) into v_rows from (
   select m.created_at as date,pr.title as product,sk.sku_code as sku,m.movement_type,m.quantity,m.on_hand_delta,m.reserved_delta,m.note,m.created_at
   from public.inventory_movements m join public.product_skus sk on sk.id=m.sku_id join public.products pr on pr.id=sk.product_id
   where m.store_id=p_store_id and m.created_at>=v_start and m.created_at<v_end
   order by m.created_at desc,m.id desc offset p_offset limit p_limit) x;
 elsif p_report_key='purchase_register' then
  select count(*) into v_total from public.purchase_orders po where po.buyer_organization_id=v_org and po.delivery_store_id=p_store_id and po.created_at>=v_start and po.created_at<v_end;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc),'[]'::jsonb) into v_rows from (
   select po.po_number,po.created_at as date,po.supplier_name_snapshot as supplier,po.supplier_gstin_snapshot as supplier_gstin,
    po.status,po.expected_delivery_date as expected_delivery,po.subtotal_paise,po.tax_total_paise as tax_paise,
    po.grand_total_paise as total_paise,po.created_at
   from public.purchase_orders po where po.buyer_organization_id=v_org and po.delivery_store_id=p_store_id and po.created_at>=v_start and po.created_at<v_end
   order by po.created_at desc,po.id desc offset p_offset limit p_limit) x;
 elsif p_report_key='supplier_invoice_register' then
  select count(*) into v_total from public.purchase_supplier_invoices si join public.purchase_orders po on po.id=si.purchase_order_id
   where po.buyer_organization_id=v_org and po.delivery_store_id=p_store_id and si.invoice_date between v_from and v_to;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.invoice_date desc),'[]'::jsonb) into v_rows from (
   select si.invoice_number,si.invoice_date,si.supplier_gstin,si.buyer_gstin,si.place_of_supply_state_code as place_of_supply,
    si.taxable_amount_paise as taxable_paise,si.cgst_paise,si.sgst_paise,si.igst_paise,si.cess_paise,
    si.invoice_total_paise,si.paid_amount_paise as paid_paise,(si.invoice_total_paise-si.paid_amount_paise) as outstanding_paise,
    si.payment_status,si.invoice_date
   from public.purchase_supplier_invoices si join public.purchase_orders po on po.id=si.purchase_order_id
   where po.buyer_organization_id=v_org and po.delivery_store_id=p_store_id and si.invoice_date between v_from and v_to
   order by si.invoice_date desc,si.id desc offset p_offset limit p_limit) x;
 elsif p_report_key='khata_ledger' then
  select count(*) into v_total from public.khata_transactions k where k.store_id=p_store_id and k.created_at>=v_start and k.created_at<v_end;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc),'[]'::jsonb) into v_rows from (
   select k.created_at as date,coalesce(nullif(btrim(pr.full_name),''),'Lokli customer') as customer,
    k.transaction_type,k.amount_paise,k.due_date,k.payment_method,k.reference_number as reference,k.note,k.created_at
   from public.khata_transactions k left join public.profiles pr on pr.id=k.customer_id
   where k.store_id=p_store_id and k.created_at>=v_start and k.created_at<v_end
   order by k.created_at desc,k.id desc offset p_offset limit p_limit) x;
 elsif p_report_key='orders_register' then
  select count(*) into v_total from public.store_orders o where o.store_id=p_store_id and o.created_at>=v_start and o.created_at<v_end;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc),'[]'::jsonb) into v_rows from (
   select o.order_number,o.created_at as date,o.status,o.payment_status,o.billing_status,
    o.item_subtotal_paise as subtotal_paise,o.discount_total_paise as discount_paise,o.tax_total_paise as tax_paise,
    o.delivery_fee_paise,o.grand_total_paise as total_paise,o.created_at
   from public.store_orders o where o.store_id=p_store_id and o.created_at>=v_start and o.created_at<v_end
   order by o.created_at desc,o.id desc offset p_offset limit p_limit) x;
 elsif p_report_key='daily_sales' then
  with days as (select (s.created_at at time zone 'Asia/Kolkata')::date as sales_day,count(*) as bill_count,sum(s.grand_total_paise)::bigint as sales_paise
   from public.pos_sales s where s.store_id=p_store_id and s.created_at>=v_start and s.created_at<v_end and s.status not in ('void','cancelled') group by 1)
  select count(*) into v_total from days;
  with days as (select (s.created_at at time zone 'Asia/Kolkata')::date as sales_day,count(*) as bill_count,sum(s.grand_total_paise)::bigint as sales_paise
   from public.pos_sales s where s.store_id=p_store_id and s.created_at>=v_start and s.created_at<v_end and s.status not in ('void','cancelled') group by 1)
  select coalesce(jsonb_agg(jsonb_build_object('date',sales_day,'bill_count',bill_count,'sales_paise',sales_paise) order by sales_day desc),'[]'::jsonb)
   into v_rows from (select * from days order by sales_day desc offset p_offset limit p_limit) d;
 elsif p_report_key='output_gst_by_rate' then
  with rates as (select coalesce(i.gst_rate_snapshot,0) gst_rate,sum(i.gross_line_paise-i.discount_paise)::bigint taxable_paise,
    sum(i.tax_paise)::bigint tax_paise,count(*) line_count
   from public.pos_sale_items i join public.pos_sales s on s.id=i.sale_id and s.store_id=i.store_id
   where i.store_id=p_store_id and s.created_at>=v_start and s.created_at<v_end and s.status not in ('void','cancelled')
   group by coalesce(i.gst_rate_snapshot,0))
  select count(*) into v_total from rates;
  with rates as (select coalesce(i.gst_rate_snapshot,0) gst_rate,sum(i.gross_line_paise-i.discount_paise)::bigint taxable_paise,
    sum(i.tax_paise)::bigint tax_paise,count(*) line_count
   from public.pos_sale_items i join public.pos_sales s on s.id=i.sale_id and s.store_id=i.store_id
   where i.store_id=p_store_id and s.created_at>=v_start and s.created_at<v_end and s.status not in ('void','cancelled')
   group by coalesce(i.gst_rate_snapshot,0))
  select coalesce(jsonb_agg(to_jsonb(x) order by x.gst_rate),'[]'::jsonb) into v_rows from
   (select * from rates order by gst_rate offset p_offset limit p_limit) x;
 elsif p_report_key='customer_summary' then
  with events as (
   select s.customer_id,s.grand_total_paise amount_paise,s.created_at from public.pos_sales s
    where s.store_id=p_store_id and s.customer_id is not null and s.source_store_order_id is null and s.status not in ('void','cancelled') and s.created_at>=v_start and s.created_at<v_end
   union all
   select o.customer_id,o.grand_total_paise,o.created_at from public.store_orders o
    where o.store_id=p_store_id and o.status='delivered' and o.created_at>=v_start and o.created_at<v_end
  ), customers as (
   select e.customer_id,count(*) purchase_count,sum(e.amount_paise)::bigint total_spend_paise,max(e.created_at) last_purchase_at
   from events e group by e.customer_id)
  select count(*) into v_total from customers;
  with events as (
   select s.customer_id,s.grand_total_paise amount_paise,s.created_at from public.pos_sales s
    where s.store_id=p_store_id and s.customer_id is not null and s.source_store_order_id is null and s.status not in ('void','cancelled') and s.created_at>=v_start and s.created_at<v_end
   union all
   select o.customer_id,o.grand_total_paise,o.created_at from public.store_orders o
    where o.store_id=p_store_id and o.status='delivered' and o.created_at>=v_start and o.created_at<v_end
  ), customers as (
   select e.customer_id,count(*) purchase_count,sum(e.amount_paise)::bigint total_spend_paise,max(e.created_at) last_purchase_at
   from events e group by e.customer_id)
  select coalesce(jsonb_agg(jsonb_build_object('customer',coalesce(nullif(btrim(pr.full_name),''),'Lokli customer'),
    'purchase_count',c.purchase_count,'total_spend_paise',c.total_spend_paise,'last_purchase_at',c.last_purchase_at)
    order by c.total_spend_paise desc),'[]'::jsonb) into v_rows
   from (select * from customers order by total_spend_paise desc,customer_id offset p_offset limit p_limit) c
   left join public.profiles pr on pr.id=c.customer_id;
 elsif p_report_key='cash_register_shifts' then
  select count(*) into v_total from public.cash_register_shifts s where s.store_id=p_store_id and s.opened_at>=v_start and s.opened_at<v_end;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.opened_at desc),'[]'::jsonb) into v_rows from (
   select coalesce(nullif(btrim(pr.full_name),''),'Cashier') as cashier_name,s.opened_at,s.closed_at,s.status,
    s.opening_cash_paise,s.cash_sales_paise,s.khata_cash_paise,s.cash_refunds_paise,s.paid_in_paise,s.paid_out_paise,
    s.expected_cash_paise,s.closing_cash_paise,s.variance_paise,s.manager_review_status,s.manager_review_note,s.opened_at
   from public.cash_register_shifts s left join public.profiles pr on pr.id=s.cashier_id
   where s.store_id=p_store_id and s.opened_at>=v_start and s.opened_at<v_end
   order by s.opened_at desc,s.id desc offset p_offset limit p_limit) x;
 else
  raise exception 'Unsupported report key';
 end if;
 return jsonb_build_object('report_key',p_report_key,'offset',p_offset,'limit',p_limit,'total_count',v_total,
  'has_more',(p_offset+p_limit)<v_total,'rows',v_rows);
end;
$function$;

revoke all on function public.get_lokli_store_report_page(uuid,text,date,date,integer,integer) from public,anon;
grant execute on function public.get_lokli_store_report_page(uuid,text,date,date,integer,integer) to authenticated;
