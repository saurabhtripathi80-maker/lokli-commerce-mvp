-- Store-scoped live reporting summary. All monetary values are integer paise.
create or replace function public.get_lokli_store_reports(p_store_id uuid,p_from_date date default null,p_to_date date default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
 v_uid uuid:=(select auth.uid());
 v_from date:=coalesce(p_from_date,(now() at time zone 'Asia/Kolkata')::date-29);
 v_to date:=coalesce(p_to_date,(now() at time zone 'Asia/Kolkata')::date);
 v_start timestamptz;v_end timestamptz;v_org uuid;v_result jsonb;
begin
 if v_uid is null or not private.has_store_permission(p_store_id,'reports.read') then raise exception 'You do not have permission to view reports for this store'; end if;
 if v_from>v_to or v_to-v_from>366 then raise exception 'Select a valid report period of up to 367 calendar days'; end if;
 select organization_id into v_org from public.stores where id=p_store_id and status='active';
 if v_org is null then raise exception 'Active store not found'; end if;
 v_start:=v_from::timestamp at time zone 'Asia/Kolkata';v_end:=(v_to+1)::timestamp at time zone 'Asia/Kolkata';
 select jsonb_build_object(
  'store_id',p_store_id,'from_date',v_from,'to_date',v_to,'generated_at',now(),
  'sales',(select jsonb_build_object('bill_count',count(*),'gross_sales_paise',coalesce(sum(s.grand_total_paise),0),
   'subtotal_paise',coalesce(sum(s.item_subtotal_paise),0),'discount_paise',coalesce(sum(s.discount_total_paise),0),
   'tax_paise',coalesce(sum(s.tax_total_paise),0),'delivery_fee_paise',coalesce(sum(s.delivery_fee_paise),0),
   'refund_paise',coalesce((select sum(r.amount_paise) from public.pos_payment_refunds r where r.store_id=p_store_id and r.created_at>=v_start and r.created_at<v_end),0),
   'net_after_refunds_paise',coalesce(sum(s.grand_total_paise),0)-coalesce((select sum(r.amount_paise) from public.pos_payment_refunds r where r.store_id=p_store_id and r.created_at>=v_start and r.created_at<v_end),0))
   from public.pos_sales s where s.store_id=p_store_id and s.created_at>=v_start and s.created_at<v_end and s.status not in ('void','cancelled')),
  'daily_sales',(select coalesce(jsonb_agg(jsonb_build_object('date',d.sales_day,'bill_count',d.bill_count,'sales_paise',d.sales_paise) order by d.sales_day),'[]'::jsonb)
   from (select (s.created_at at time zone 'Asia/Kolkata')::date sales_day,count(*) bill_count,sum(s.grand_total_paise) sales_paise from public.pos_sales s
    where s.store_id=p_store_id and s.created_at>=v_start and s.created_at<v_end and s.status not in ('void','cancelled') group by 1) d),
  'payment_methods',(select coalesce(jsonb_agg(jsonb_build_object('method',p.payment_method,'amount_paise',p.amount_paise,'payment_count',p.payment_count) order by p.payment_method),'[]'::jsonb)
   from (select payment_method,sum(amount_paise) amount_paise,count(*) payment_count from public.pos_payments where store_id=p_store_id and created_at>=v_start and created_at<v_end group by payment_method) p),
  'khata_collections',(select jsonb_build_object('repayments_paise',coalesce(sum(k.amount_paise),0),'repayment_count',count(*)) from public.khata_transactions k
   where k.store_id=p_store_id and k.transaction_type='repayment' and k.created_at>=v_start and k.created_at<v_end),
  'orders',(select jsonb_build_object('order_count',count(*),'ordered_value_paise',coalesce(sum(o.grand_total_paise),0),
   'accepted_count',count(*) filter(where o.status in ('accepted','preparing','ready_for_dispatch','out_for_delivery','delivered')),
   'delivered_count',count(*) filter(where o.status='delivered'),'cancelled_count',count(*) filter(where o.status='cancelled'),
   'unbilled_count',count(*) filter(where o.billing_status='not_billed')) from public.store_orders o
   where o.store_id=p_store_id and o.created_at>=v_start and o.created_at<v_end),
  'inventory',(select jsonb_build_object('sku_count',count(*),'on_hand_quantity',coalesce(sum(i.on_hand_quantity),0),
   'reserved_quantity',coalesce(sum(i.reserved_quantity),0),'available_quantity',coalesce(sum(i.on_hand_quantity-i.reserved_quantity),0),
   'low_stock_count',count(*) filter(where i.on_hand_quantity-i.reserved_quantity<=i.reorder_level),
   'zero_stock_count',count(*) filter(where i.on_hand_quantity-i.reserved_quantity<=0)) from public.store_inventory i where i.store_id=p_store_id),
  'inventory_movements',(select coalesce(jsonb_agg(jsonb_build_object('movement_type',m.movement_type,'quantity',m.quantity,'on_hand_delta',m.on_hand_delta,'movement_count',m.movement_count) order by m.movement_type),'[]'::jsonb)
   from (select movement_type,sum(quantity) quantity,sum(on_hand_delta) on_hand_delta,count(*) movement_count from public.inventory_movements
    where store_id=p_store_id and created_at>=v_start and created_at<v_end group by movement_type) m),
  'purchases',(select jsonb_build_object('po_count',count(*),'po_value_paise',coalesce(sum(po.grand_total_paise),0),
   'open_count',count(*) filter(where po.status not in ('received','rejected','cancelled')),'received_count',count(*) filter(where po.status='received'))
   from public.purchase_orders po where po.buyer_organization_id=v_org and po.delivery_store_id=p_store_id and po.created_at>=v_start and po.created_at<v_end),
  'supplier_invoices',(select jsonb_build_object('invoice_count',count(*),'taxable_paise',coalesce(sum(si.taxable_amount_paise),0),
   'cgst_paise',coalesce(sum(si.cgst_paise),0),'sgst_paise',coalesce(sum(si.sgst_paise),0),'igst_paise',coalesce(sum(si.igst_paise),0),
   'cess_paise',coalesce(sum(si.cess_paise),0),'invoice_total_paise',coalesce(sum(si.invoice_total_paise),0),
   'paid_paise',coalesce(sum(si.paid_amount_paise),0),'outstanding_paise',coalesce(sum(si.invoice_total_paise-si.paid_amount_paise),0))
   from public.purchase_supplier_invoices si join public.purchase_orders po on po.id=si.purchase_order_id
   where po.buyer_organization_id=v_org and po.delivery_store_id=p_store_id and si.invoice_date between v_from and v_to),
  'output_gst_by_rate',(select coalesce(jsonb_agg(jsonb_build_object('gst_rate',g.gst_rate,'taxable_paise',g.taxable_paise,'tax_paise',g.tax_paise,'line_count',g.line_count) order by g.gst_rate),'[]'::jsonb)
   from (select coalesce(i.gst_rate_snapshot,0) gst_rate,sum(i.gross_line_paise-i.discount_paise) taxable_paise,sum(i.tax_paise) tax_paise,count(*) line_count
    from public.pos_sale_items i join public.pos_sales s on s.id=i.sale_id and s.store_id=i.store_id
    where i.store_id=p_store_id and s.created_at>=v_start and s.created_at<v_end and s.status not in ('void','cancelled')
    group by coalesce(i.gst_rate_snapshot,0)) g),
  'khata_outstanding',(select jsonb_build_object('customer_accounts',count(distinct c.customer_id),'outstanding_paise',coalesce(sum(c.remaining_paise),0))
   from (select t.customer_id,greatest(t.amount_paise-coalesce(a.allocated_paise,0),0)::bigint remaining_paise from public.khata_transactions t
    left join lateral(select sum(x.amount_paise)::bigint allocated_paise from public.khata_repayment_allocations x where x.credit_transaction_id=t.id) a on true
    where t.store_id=p_store_id and t.transaction_type in ('credit_sale','opening_balance')) c),
  'limitations',jsonb_build_array('Gross profit is not calculated because verified batch-cost/FIFO valuation is not yet available.','GST output is a summary by rate, not a government-fileable GSTR return.','POS bills are sales source; online orders are displayed separately and are not added again.')
 ) into v_result;
 return v_result;
end;$$;
revoke all on function public.get_lokli_store_reports(uuid,date,date) from public,anon;
grant execute on function public.get_lokli_store_reports(uuid,date,date) to authenticated;