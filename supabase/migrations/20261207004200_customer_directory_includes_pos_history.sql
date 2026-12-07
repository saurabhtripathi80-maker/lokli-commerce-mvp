create or replace function public.get_lokli_store_customers(p_store_id uuid)
returns table (
 customer_id uuid,customer_name text,customer_phone text,order_count bigint,delivered_order_count bigint,
 total_spend_paise bigint,average_order_paise bigint,last_order_at timestamptz,segment text,tags text[],internal_notes text
)
language plpgsql stable security definer set search_path=''
as $$
begin
 if auth.uid() is null or not private.has_store_permission(p_store_id,'customers.read') then raise exception 'You do not have permission to view this store customer list'; end if;
 return query
 with activity as (
  select so.customer_id,so.status,coalesce(so.billed_total_paise,so.grand_total_paise)::bigint as amount_paise,so.created_at
  from public.store_orders so
  where so.store_id=p_store_id
    and not exists(select 1 from public.pos_sales ps where ps.source_store_order_id=so.id and ps.store_id=so.store_id)
  union all
  select ps.customer_id,'delivered'::text,ps.grand_total_paise,ps.created_at
  from public.pos_sales ps
  where ps.store_id=p_store_id and ps.customer_id is not null and ps.source_store_order_id is null and ps.status='completed'
 ), customer_totals as (
  select a.customer_id,count(*) filter(where a.status not in ('cancelled','rejected'))::bigint as orders,
   count(*) filter(where a.status='delivered')::bigint as delivered,
   coalesce(sum(a.amount_paise) filter(where a.status not in ('cancelled','rejected')),0)::bigint as spend,
   coalesce(round(avg(a.amount_paise) filter(where a.status not in ('cancelled','rejected'))),0)::bigint as average_order,
   max(a.created_at) filter(where a.status not in ('cancelled','rejected')) as last_order
  from activity a group by a.customer_id
 )
 select ct.customer_id,coalesce(nullif(btrim(p.full_name),''),'Lokli customer'),p.phone,
  ct.orders,ct.delivered,ct.spend,ct.average_order,ct.last_order,
  case when ct.last_order is not null and ct.last_order<now()-interval '30 days' then 'inactive'
   when ct.orders>=5 then 'loyal' when ct.orders>=2 then 'repeat' else 'new' end,
  coalesce(rel.tags,'{}'::text[]),rel.internal_notes
 from customer_totals ct
 join public.profiles p on p.id=ct.customer_id and p.role='customer' and p.account_status='active'
 left join public.store_customer_relationships rel on rel.store_id=p_store_id and rel.customer_id=ct.customer_id
 order by ct.last_order desc nulls last,ct.spend desc;
end;
$$;

create or replace function public.get_lokli_store_customer_orders(p_store_id uuid,p_customer_id uuid)
returns table (
 store_order_id uuid,order_number text,order_status text,payment_status text,billing_status text,
 order_total_paise bigint,order_date timestamptz,item_count bigint
)
language plpgsql stable security definer set search_path=''
as $$
begin
 if auth.uid() is null or not private.has_store_permission(p_store_id,'customers.read') then raise exception 'You do not have permission to view this store customer history'; end if;
 return query
 select x.store_order_id,x.order_number,x.order_status,x.payment_status,x.billing_status,x.order_total_paise,x.order_date,x.item_count
 from (
  select so.id as store_order_id,so.order_number,so.status as order_status,so.payment_status,so.billing_status,
   coalesce(so.billed_total_paise,so.grand_total_paise)::bigint as order_total_paise,so.created_at as order_date,count(oi.id)::bigint as item_count
  from public.store_orders so
  left join public.store_order_items oi on oi.store_order_id=so.id and oi.store_id=so.store_id
  where so.store_id=p_store_id and so.customer_id=p_customer_id
  group by so.id
  union all
  select ps.id,ps.sale_number,'completed'::text,
   case when coalesce(pay.paid_paise,0)>=ps.grand_total_paise then 'paid' when coalesce(pay.paid_paise,0)>0 then 'partially_paid' else 'unpaid' end,
   'billed'::text,ps.grand_total_paise,ps.created_at,count(si.id)::bigint
  from public.pos_sales ps
  left join public.pos_sale_items si on si.sale_id=ps.id and si.store_id=ps.store_id
  left join lateral(select sum(pp.amount_paise)::bigint as paid_paise from public.pos_payments pp where pp.sale_id=ps.id and pp.store_id=ps.store_id) pay on true
  where ps.store_id=p_store_id and ps.customer_id=p_customer_id and ps.source_store_order_id is null
  group by ps.id,pay.paid_paise
 ) x
 order by x.order_date desc limit 20;
end;
$$;
revoke all on function public.get_lokli_store_customers(uuid) from public,anon;
revoke all on function public.get_lokli_store_customer_orders(uuid,uuid) from public,anon;
grant execute on function public.get_lokli_store_customers(uuid) to authenticated;
grant execute on function public.get_lokli_store_customer_orders(uuid,uuid) to authenticated;