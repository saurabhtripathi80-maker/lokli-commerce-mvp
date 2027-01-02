begin;

-- Customer directory: keep the store order as the canonical order record.
-- A linked POS sale is its billing/payment record, not a reason to hide the
-- customer from the retailer's store relationship directory.
create or replace function public.get_lokli_store_customers(p_store_id uuid)
returns table(
  customer_id uuid,
  customer_name text,
  customer_phone text,
  order_count bigint,
  delivered_order_count bigint,
  total_spend_paise bigint,
  average_order_paise bigint,
  last_order_at timestamptz,
  segment text,
  tags text[],
  internal_notes text
)
language plpgsql
stable
security definer
set search_path=''
as $function$
begin
  if auth.uid() is null or not private.has_store_permission(p_store_id,'customers.read') then
    raise exception 'You do not have permission to view this store customer list';
  end if;

  return query
  with activity as (
    select
      so.customer_id,
      so.status,
      coalesce(so.billed_total_paise,so.grand_total_paise)::bigint as amount_paise,
      so.created_at
    from public.store_orders so
    where so.store_id=p_store_id

    union all

    select
      ps.customer_id,
      'delivered'::text,
      ps.grand_total_paise,
      ps.created_at
    from public.pos_sales ps
    where ps.store_id=p_store_id
      and ps.customer_id is not null
      and ps.source_store_order_id is null
      and ps.status='completed'
  ),
  customer_totals as (
    select
      a.customer_id,
      count(*) filter(where a.status not in ('cancelled','rejected'))::bigint as orders,
      count(*) filter(where a.status='delivered')::bigint as delivered,
      coalesce(sum(a.amount_paise) filter(where a.status not in ('cancelled','rejected')),0)::bigint as spend,
      coalesce(round(avg(a.amount_paise) filter(where a.status not in ('cancelled','rejected'))),0)::bigint as average_order,
      max(a.created_at) filter(where a.status not in ('cancelled','rejected')) as last_order
    from activity a
    where a.customer_id is not null
    group by a.customer_id
  )
  select
    ct.customer_id,
    coalesce(nullif(btrim(p.full_name),''),'Lokli customer')::text,
    p.phone::text,
    ct.orders,
    ct.delivered,
    ct.spend,
    ct.average_order,
    ct.last_order,
    case
      when ct.last_order is not null and ct.last_order<now()-interval '30 days' then 'inactive'
      when ct.orders>=5 then 'loyal'
      when ct.orders>=2 then 'repeat'
      else 'new'
    end::text,
    coalesce(rel.tags,'{}'::text[]),
    rel.internal_notes::text
  from customer_totals ct
  join public.profiles p
    on p.id=ct.customer_id
   and p.role='customer'
   and p.account_status='active'
  left join public.store_customer_relationships rel
    on rel.store_id=p_store_id
   and rel.customer_id=ct.customer_id
  order by ct.last_order desc nulls last,ct.spend desc;
end;
$function$;

revoke all on function public.get_lokli_store_customers(uuid) from public,anon;
grant execute on function public.get_lokli_store_customers(uuid) to authenticated,service_role;

-- PostgREST resolves named RPC payloads from the input argument names.
-- The previous wrappers had unnamed uuid arguments, despite clients passing
-- p_campaign_id. Recreate them with stable names and retain private auth checks.
drop function if exists public.get_lokli_market_group_buy_summary(uuid);
create function public.get_lokli_market_group_buy_summary(p_campaign_id uuid)
returns jsonb
language sql
security invoker
set search_path=''
as $function$
  select private.get_lokli_market_group_buy_summary(p_campaign_id);
$function$;
revoke all on function public.get_lokli_market_group_buy_summary(uuid) from public,anon;
grant execute on function public.get_lokli_market_group_buy_summary(uuid) to authenticated,service_role;

drop function if exists public.get_lokli_supplier_group_buy_summary(uuid);
create function public.get_lokli_supplier_group_buy_summary(p_campaign_id uuid)
returns jsonb
language sql
security invoker
set search_path=''
as $function$
  select private.get_lokli_supplier_group_buy_summary(p_campaign_id);
$function$;
revoke all on function public.get_lokli_supplier_group_buy_summary(uuid) from public,anon;
grant execute on function public.get_lokli_supplier_group_buy_summary(uuid) to authenticated,service_role;

notify pgrst,'reload schema';
commit;
