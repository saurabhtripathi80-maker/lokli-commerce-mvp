-- Customer purchase summary. Online orders are not double-counted with their POS bills.
create or replace function public.get_lokli_store_customer_report(p_store_id uuid,p_from_date date default null,p_to_date date default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_uid uuid:=(select auth.uid());v_from date:=coalesce(p_from_date,(now() at time zone 'Asia/Kolkata')::date-29);
 v_to date:=coalesce(p_to_date,(now() at time zone 'Asia/Kolkata')::date);v_start timestamptz;v_end timestamptz;v_rows jsonb;
begin
 if v_uid is null or not private.has_store_permission(p_store_id,'reports.read') then raise exception 'Reports permission required for this store'; end if;
 if v_from>v_to or v_to-v_from>366 then raise exception 'Invalid report date range'; end if;
 v_start:=v_from::timestamp at time zone 'Asia/Kolkata';v_end:=(v_to+1)::timestamp at time zone 'Asia/Kolkata';
 with events as(
  select s.customer_id,s.grand_total_paise amount_paise,s.created_at,s.sale_number reference from public.pos_sales s
   where s.store_id=p_store_id and s.customer_id is not null and s.source_store_order_id is null and s.status not in ('void','cancelled') and s.created_at>=v_start and s.created_at<v_end
  union all
  select o.customer_id,o.grand_total_paise,o.created_at,o.order_number from public.store_orders o
   where o.store_id=p_store_id and o.status='delivered' and o.created_at>=v_start and o.created_at<v_end
 )
 select coalesce(jsonb_agg(jsonb_build_object('customer',coalesce(nullif(btrim(p.full_name),''),'Lokli customer'),
  'purchase_count',e.purchase_count,'total_spend_paise',e.total_spend_paise,'last_purchase_at',e.last_purchase_at) order by e.total_spend_paise desc),'[]'::jsonb)
 into v_rows from (select customer_id,count(*) purchase_count,sum(amount_paise)::bigint total_spend_paise,max(created_at) last_purchase_at from events group by customer_id) e
 left join public.profiles p on p.id=e.customer_id;
 return v_rows;
end;$$;
revoke all on function public.get_lokli_store_customer_report(uuid,date,date) from public,anon;
grant execute on function public.get_lokli_store_customer_report(uuid,date,date) to authenticated;