-- Detail ledgers for separate retailer business-document exports.
create or replace function public.get_lokli_store_report_documents(p_store_id uuid,p_from_date date default null,p_to_date date default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
 v_uid uuid:=(select auth.uid());v_from date:=coalesce(p_from_date,(now() at time zone 'Asia/Kolkata')::date-29);
 v_to date:=coalesce(p_to_date,(now() at time zone 'Asia/Kolkata')::date);v_start timestamptz;v_end timestamptz;v_org uuid;v_data jsonb;
begin
 if v_uid is null or not private.has_store_permission(p_store_id,'reports.read') then raise exception 'Reports permission required for this store'; end if;
 if v_from>v_to or v_to-v_from>366 then raise exception 'Invalid report date range'; end if;
 select organization_id into v_org from public.stores where id=p_store_id and status='active';
 if v_org is null then raise exception 'Active store not found'; end if;
 v_start:=v_from::timestamp at time zone 'Asia/Kolkata';v_end:=(v_to+1)::timestamp at time zone 'Asia/Kolkata';
 select jsonb_build_object(
 'sales_ledger',(select coalesce(jsonb_agg(jsonb_build_object('bill_number',s.sale_number,'date',s.created_at,'status',s.status,'source_order',s.source_order_number,
  'subtotal_paise',s.item_subtotal_paise,'discount_paise',s.discount_total_paise,'tax_paise',s.tax_total_paise,'delivery_fee_paise',s.delivery_fee_paise,'total_paise',s.grand_total_paise) order by s.created_at desc),'[]'::jsonb)
  from public.pos_sales s where s.store_id=p_store_id and s.created_at>=v_start and s.created_at<v_end),
 'payment_ledger',(select coalesce(jsonb_agg(jsonb_build_object('date',p.created_at,'bill_number',s.sale_number,'method',p.payment_method,'amount_paise',p.amount_paise,'reference',p.reference_note) order by p.created_at desc),'[]'::jsonb)
  from public.pos_payments p left join public.pos_sales s on s.id=p.sale_id and s.store_id=p.store_id where p.store_id=p_store_id and p.created_at>=v_start and p.created_at<v_end),
 'refund_ledger',(select coalesce(jsonb_agg(jsonb_build_object('date',r.created_at,'bill_number',s.sale_number,'method',r.refund_method,'amount_paise',r.amount_paise,'reason',r.reason,'reference',r.reference_note) order by r.created_at desc),'[]'::jsonb)
  from public.pos_payment_refunds r left join public.pos_sales s on s.id=r.sale_id and s.store_id=r.store_id where r.store_id=p_store_id and r.created_at>=v_start and r.created_at<v_end),
 'stock_register',(select coalesce(jsonb_agg(jsonb_build_object('product',p.title,'brand',p.brand_name,'sku',sk.sku_code,'barcode',sk.barcode,'hsn',sk.hsn_code,'unit',sk.quantity_unit,
  'on_hand',i.on_hand_quantity,'reserved',i.reserved_quantity,'available',i.on_hand_quantity-i.reserved_quantity,'reorder_level',i.reorder_level) order by p.title,sk.sku_code),'[]'::jsonb)
  from public.store_inventory i join public.product_skus sk on sk.id=i.sku_id join public.products p on p.id=sk.product_id where i.store_id=p_store_id),
 'stock_movements',(select coalesce(jsonb_agg(jsonb_build_object('date',m.created_at,'product',p.title,'sku',sk.sku_code,'movement_type',m.movement_type,'quantity',m.quantity,
  'on_hand_delta',m.on_hand_delta,'reserved_delta',m.reserved_delta,'note',m.note) order by m.created_at desc),'[]'::jsonb)
  from public.inventory_movements m join public.product_skus sk on sk.id=m.sku_id join public.products p on p.id=sk.product_id where m.store_id=p_store_id and m.created_at>=v_start and m.created_at<v_end),
 'purchase_register',(select coalesce(jsonb_agg(jsonb_build_object('po_number',po.po_number,'date',po.created_at,'supplier',po.supplier_name_snapshot,'supplier_gstin',po.supplier_gstin_snapshot,
  'status',po.status,'expected_delivery',po.expected_delivery_date,'subtotal_paise',po.subtotal_paise,'tax_paise',po.tax_total_paise,'total_paise',po.grand_total_paise) order by po.created_at desc),'[]'::jsonb)
  from public.purchase_orders po where po.buyer_organization_id=v_org and po.delivery_store_id=p_store_id and po.created_at>=v_start and po.created_at<v_end),
 'supplier_invoice_register',(select coalesce(jsonb_agg(jsonb_build_object('invoice_number',si.invoice_number,'invoice_date',si.invoice_date,'supplier_gstin',si.supplier_gstin,
  'buyer_gstin',si.buyer_gstin,'place_of_supply',si.place_of_supply_state_code,'taxable_paise',si.taxable_amount_paise,'cgst_paise',si.cgst_paise,'sgst_paise',si.sgst_paise,
  'igst_paise',si.igst_paise,'cess_paise',si.cess_paise,'invoice_total_paise',si.invoice_total_paise,'paid_paise',si.paid_amount_paise,
  'outstanding_paise',si.invoice_total_paise-si.paid_amount_paise,'payment_status',si.payment_status) order by si.invoice_date desc),'[]'::jsonb)
  from public.purchase_supplier_invoices si join public.purchase_orders po on po.id=si.purchase_order_id
  where po.buyer_organization_id=v_org and po.delivery_store_id=p_store_id and si.invoice_date between v_from and v_to),
 'khata_ledger',(select coalesce(jsonb_agg(jsonb_build_object('date',k.created_at,'customer',coalesce(nullif(btrim(pr.full_name),''),'Lokli customer'),
  'transaction_type',k.transaction_type,'amount_paise',k.amount_paise,'due_date',k.due_date,'payment_method',k.payment_method,'reference',k.reference_number,'note',k.note) order by k.created_at desc),'[]'::jsonb)
  from public.khata_transactions k left join public.profiles pr on pr.id=k.customer_id where k.store_id=p_store_id and k.created_at>=v_start and k.created_at<v_end),
 'orders_register',(select coalesce(jsonb_agg(jsonb_build_object('order_number',o.order_number,'date',o.created_at,'status',o.status,'payment_status',o.payment_status,
  'billing_status',o.billing_status,'subtotal_paise',o.item_subtotal_paise,'discount_paise',o.discount_total_paise,'tax_paise',o.tax_total_paise,
  'delivery_fee_paise',o.delivery_fee_paise,'total_paise',o.grand_total_paise) order by o.created_at desc),'[]'::jsonb)
  from public.store_orders o where o.store_id=p_store_id and o.created_at>=v_start and o.created_at<v_end)
 ) into v_data;
 return v_data;
end;$$;
revoke all on function public.get_lokli_store_report_documents(uuid,date,date) from public,anon;
grant execute on function public.get_lokli_store_report_documents(uuid,date,date) to authenticated;