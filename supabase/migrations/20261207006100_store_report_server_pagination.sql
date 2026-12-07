create or replace function public.get_lokli_store_report_page(
 p_store_id uuid,p_report_key text,p_from_date date default null,p_to_date date default null,
 p_offset integer default 0,p_limit integer default 100
) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
 v_from date:=coalesce(p_from_date,(now() at time zone 'Asia/Kolkata')::date-29);
 v_to date:=coalesce(p_to_date,(now() at time zone 'Asia/Kolkata')::date);
 v_all jsonb;v_rows jsonb:='[]'::jsonb;v_total integer:=0;v_i integer;
begin
 if auth.uid() is null or not private.has_store_permission(p_store_id,'reports.read') then raise exception 'Reports permission required for this store'; end if;
 if v_from>v_to or v_to-v_from>366 then raise exception 'Invalid report date range'; end if;
 if p_offset<0 or p_limit<1 or p_limit>200 then raise exception 'Invalid report page'; end if;
 if p_report_key in ('sales_ledger','payment_ledger','refund_ledger','stock_register','stock_movements','purchase_register','supplier_invoice_register','khata_ledger','orders_register') then
  v_all:=public.get_lokli_store_report_documents(p_store_id,v_from,v_to)->p_report_key;
 elsif p_report_key='daily_sales' then v_all:=public.get_lokli_store_reports(p_store_id,v_from,v_to)->'daily_sales';
 elsif p_report_key='output_gst_by_rate' then v_all:=public.get_lokli_store_reports(p_store_id,v_from,v_to)->'output_gst_by_rate';
 elsif p_report_key='customer_summary' then v_all:=public.get_lokli_store_customer_report(p_store_id,v_from,v_to);
 elsif p_report_key='cash_register_shifts' then v_all:=public.get_lokli_cash_register_reconciliation(p_store_id,v_from,v_to)->'shifts';
 else raise exception 'Unsupported report key'; end if;
 if v_all is null or jsonb_typeof(v_all)<>'array' then v_all:='[]'::jsonb; end if;
 v_total:=jsonb_array_length(v_all);
 for v_i in p_offset..least(p_offset+p_limit-1,v_total-1) loop v_rows:=v_rows||(v_all->v_i); end loop;
 return jsonb_build_object('report_key',p_report_key,'offset',p_offset,'limit',p_limit,'total_count',v_total,'has_more',(p_offset+p_limit)<v_total,'rows',v_rows);
end;$$;
revoke all on function public.get_lokli_store_report_page(uuid,text,date,date,integer,integer) from public,anon;
grant execute on function public.get_lokli_store_report_page(uuid,text,date,date,integer,integer) to authenticated;