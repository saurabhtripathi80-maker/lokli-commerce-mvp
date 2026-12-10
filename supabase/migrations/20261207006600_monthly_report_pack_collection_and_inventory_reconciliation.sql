-- Keep POS tender collections and Khata repayments separate; match inventory to published assortment.
CREATE OR REPLACE FUNCTION private.generate_lokli_monthly_store_report_packs()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_schedule record;v_start date;v_end date;v_count integer:=0;v_summary jsonb;v_cash jsonb;v_org uuid;
 v_start_ts timestamptz;v_end_ts timestamptz;
begin
 v_start:=date_trunc('month',(now() at time zone 'Asia/Kolkata')-interval '1 month')::date;
 v_end:=(date_trunc('month',now() at time zone 'Asia/Kolkata')::date-1);
 v_start_ts:=v_start::timestamp at time zone 'Asia/Kolkata';
 v_end_ts:=(v_end+1)::timestamp at time zone 'Asia/Kolkata';
 for v_schedule in select s.store_id from public.store_report_schedules s join public.stores st on st.id=s.store_id
  where s.enabled=true and st.status='active' order by s.store_id
 loop
  if exists(select 1 from public.store_monthly_report_packs p where p.store_id=v_schedule.store_id and p.period_start=v_start) then continue; end if;
  select organization_id into v_org from public.stores where id=v_schedule.store_id and status='active';
  if v_org is null then continue; end if;
  select jsonb_build_object(
   'store_id',v_schedule.store_id,'from_date',v_start,'to_date',v_end,'generated_at',now(),
   'sales',(select jsonb_build_object('bill_count',count(*),'gross_sales_paise',coalesce(sum(s.grand_total_paise),0),
     'discount_paise',coalesce(sum(s.discount_total_paise),0),'tax_paise',coalesce(sum(s.tax_total_paise),0),
     'refund_paise',coalesce((select sum(r.amount_paise) from public.pos_payment_refunds r where r.store_id=v_schedule.store_id and r.created_at>=v_start_ts and r.created_at<v_end_ts),0),
     'net_after_refunds_paise',coalesce(sum(s.grand_total_paise),0)-coalesce((select sum(r.amount_paise) from public.pos_payment_refunds r where r.store_id=v_schedule.store_id and r.created_at>=v_start_ts and r.created_at<v_end_ts),0))
    from public.pos_sales s where s.store_id=v_schedule.store_id and s.created_at>=v_start_ts and s.created_at<v_end_ts and s.status not in ('void','cancelled')),
   'pos_payment_collections',(select jsonb_build_object('collected_paise',coalesce(sum(p.amount_paise),0),'payment_count',count(*),
     'by_method',coalesce((select jsonb_agg(jsonb_build_object('method',m.payment_method,'amount_paise',m.amount_paise,'payment_count',m.payment_count) order by m.payment_method)
      from (select payment_method,sum(amount_paise)::bigint amount_paise,count(*) payment_count from public.pos_payments
       where store_id=v_schedule.store_id and created_at>=v_start_ts and created_at<v_end_ts group by payment_method) m),'[]'::jsonb))
    from public.pos_payments p where p.store_id=v_schedule.store_id and p.created_at>=v_start_ts and p.created_at<v_end_ts),
   'inventory',(select jsonb_build_object('sku_count',count(o.sku_id),
     'on_hand_quantity',coalesce(sum(coalesce(i.on_hand_quantity,0)),0),'reserved_quantity',coalesce(sum(coalesce(i.reserved_quantity,0)),0),
     'available_quantity',coalesce(sum(coalesce(i.on_hand_quantity,0)-coalesce(i.reserved_quantity,0)),0),
     'low_stock_count',count(*) filter(where coalesce(i.on_hand_quantity,0)-coalesce(i.reserved_quantity,0)<=coalesce(i.reorder_level,0)),
     'zero_stock_count',count(*) filter(where coalesce(i.on_hand_quantity,0)-coalesce(i.reserved_quantity,0)<=0))
    from public.store_product_offers o left join public.store_inventory i on i.store_id=o.store_id and i.sku_id=o.sku_id
    where o.store_id=v_schedule.store_id and o.status='published' and o.available_for_sale=true),
   'purchases',(select jsonb_build_object('po_count',count(*),'po_value_paise',coalesce(sum(po.grand_total_paise),0),
     'open_count',count(*) filter(where po.status not in ('received','rejected','cancelled')))
    from public.purchase_orders po where po.buyer_organization_id=v_org and po.delivery_store_id=v_schedule.store_id and po.created_at>=v_start_ts and po.created_at<v_end_ts),
   'supplier_invoices',(select jsonb_build_object('invoice_count',count(*),'invoice_total_paise',coalesce(sum(si.invoice_total_paise),0),
     'paid_paise',coalesce(sum(si.paid_amount_paise),0),'outstanding_paise',coalesce(sum(si.invoice_total_paise-si.paid_amount_paise),0),
     'cgst_paise',coalesce(sum(si.cgst_paise),0),'sgst_paise',coalesce(sum(si.sgst_paise),0),'igst_paise',coalesce(sum(si.igst_paise),0))
    from public.purchase_supplier_invoices si join public.purchase_orders po on po.id=si.purchase_order_id
    where po.buyer_organization_id=v_org and po.delivery_store_id=v_schedule.store_id and si.invoice_date between v_start and v_end),
   'khata_collections',(select jsonb_build_object('repayments_paise',coalesce(sum(k.amount_paise),0),'repayment_count',count(*))
    from public.khata_transactions k where k.store_id=v_schedule.store_id and k.transaction_type='repayment'
     and k.created_at>=v_start_ts and k.created_at<v_end_ts),
   'khata_outstanding',(select jsonb_build_object('customer_accounts',count(distinct t.customer_id),
     'outstanding_paise',coalesce(sum(greatest(t.amount_paise-coalesce(a.allocated_paise,0),0)),0))
    from public.khata_transactions t left join lateral(select sum(x.amount_paise)::bigint allocated_paise
     from public.khata_repayment_allocations x where x.credit_transaction_id=t.id) a on true
    where t.store_id=v_schedule.store_id and t.transaction_type in ('credit_sale','opening_balance')),
   'limitations',jsonb_build_array('Gross profit is not included because verified batch-cost/FIFO valuation is not yet available.','GST figures are management summaries, not statutory GSTR returns.','Supplier payables are shown separately from customer collections.')
  ) into v_summary;
  select jsonb_build_object(
   'from_date',v_start,'to_date',v_end,
   'summary',(select jsonb_build_object('shift_count',count(*),'closed_count',count(*) filter(where s.status='closed'),
     'open_count',count(*) filter(where s.status='open'),'pending_review_count',count(*) filter(where s.status='closed' and s.manager_review_status='pending'),
     'flagged_count',count(*) filter(where s.manager_review_status='flagged'),
     'variance_paise',coalesce(sum(s.variance_paise) filter(where s.status='closed'),0),
     'closing_cash_paise',coalesce(sum(s.closing_cash_paise) filter(where s.status='closed'),0))
    from public.cash_register_shifts s where s.store_id=v_schedule.store_id and s.opened_at>=v_start_ts and s.opened_at<v_end_ts),
   'shifts',(select coalesce(jsonb_agg(jsonb_build_object('cashier_name',coalesce(nullif(btrim(pr.full_name),''),'Cashier'),
     'opened_at',s.opened_at,'closed_at',s.closed_at,'status',s.status,'opening_cash_paise',s.opening_cash_paise,
     'cash_sales_paise',s.cash_sales_paise,'khata_cash_paise',s.khata_cash_paise,'cash_refunds_paise',s.cash_refunds_paise,
     'paid_in_paise',s.paid_in_paise,'paid_out_paise',s.paid_out_paise,'expected_cash_paise',s.expected_cash_paise,
     'closing_cash_paise',s.closing_cash_paise,'variance_paise',s.variance_paise,'manager_review_status',s.manager_review_status,
     'manager_review_note',s.manager_review_note) order by s.opened_at desc),'[]'::jsonb)
    from public.cash_register_shifts s left join public.profiles pr on pr.id=s.cashier_id
    where s.store_id=v_schedule.store_id and s.opened_at>=v_start_ts and s.opened_at<v_end_ts)
  ) into v_cash;
  insert into public.store_monthly_report_packs(store_id,period_start,period_end,summary,cash_reconciliation,included_reports)
  values(v_schedule.store_id,v_start,v_end,v_summary,v_cash,
   jsonb_build_array('sales_and_billing','pos_payment_collections','refunds','inventory_snapshot','purchases_and_supplier_payables','gst_management_summary','khata_outstanding','cashier_shift_reconciliation'))
  on conflict(store_id,period_start) do nothing;
  if found then v_count:=v_count+1; end if;
 end loop;
 return v_count;
end;$function$
;
revoke all on function private.generate_lokli_monthly_store_report_packs() from public,anon,authenticated;
