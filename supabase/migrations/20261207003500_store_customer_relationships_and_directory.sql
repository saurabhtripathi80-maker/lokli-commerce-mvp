create table if not exists public.store_customer_relationships (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  customer_id uuid not null references public.profiles(id) on delete cascade,
  tags text[] not null default '{}',
  internal_notes text,
  created_by uuid not null references auth.users(id),
  updated_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (store_id, customer_id),
  constraint store_customer_relationships_tags_count check (cardinality(tags) <= 10),
  constraint store_customer_relationships_notes_length check (internal_notes is null or char_length(internal_notes) <= 2000)
);

create index if not exists store_customer_relationships_store_customer_idx
  on public.store_customer_relationships(store_id, customer_id);
alter table public.store_customer_relationships enable row level security;
revoke all on public.store_customer_relationships from anon, authenticated;
grant select on public.store_customer_relationships to authenticated;
drop policy if exists store_customer_relationships_select on public.store_customer_relationships;
create policy store_customer_relationships_select on public.store_customer_relationships
for select to authenticated
using (private.has_store_permission(store_id, 'customers.read'));

create or replace function public.get_lokli_store_customers(p_store_id uuid)
returns table (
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
security definer
stable
set search_path = ''
as $$
begin
  if auth.uid() is null or not private.has_store_permission(p_store_id, 'customers.read') then
    raise exception 'You do not have permission to view this store customer list';
  end if;

  return query
  with customer_totals as (
    select
      so.customer_id,
      count(*) filter (where so.status not in ('cancelled','rejected'))::bigint as orders,
      count(*) filter (where so.status = 'delivered')::bigint as delivered,
      coalesce(sum(coalesce(so.billed_total_paise, so.grand_total_paise))
        filter (where so.status not in ('cancelled','rejected')), 0)::bigint as spend,
      coalesce(round(avg(coalesce(so.billed_total_paise, so.grand_total_paise))
        filter (where so.status not in ('cancelled','rejected'))), 0)::bigint as average_order,
      max(so.created_at) filter (where so.status not in ('cancelled','rejected')) as last_order
    from public.store_orders so
    where so.store_id = p_store_id
    group by so.customer_id
  )
  select
    ct.customer_id,
    coalesce(nullif(btrim(p.full_name), ''), 'Lokli customer') as customer_name,
    p.phone as customer_phone,
    ct.orders,
    ct.delivered,
    ct.spend,
    ct.average_order,
    ct.last_order,
    case
      when ct.last_order is not null and ct.last_order < now() - interval '30 days' then 'inactive'
      when ct.orders >= 5 then 'loyal'
      when ct.orders >= 2 then 'repeat'
      else 'new'
    end as segment,
    coalesce(rel.tags, '{}'::text[]) as tags,
    rel.internal_notes
  from customer_totals ct
  join public.profiles p on p.id = ct.customer_id and p.role = 'customer' and p.account_status = 'active'
  left join public.store_customer_relationships rel
    on rel.store_id = p_store_id and rel.customer_id = ct.customer_id
  order by ct.last_order desc nulls last, ct.spend desc;
end;
$$;

create or replace function public.get_lokli_store_customer_orders(p_store_id uuid, p_customer_id uuid)
returns table (
  store_order_id uuid,
  order_number text,
  order_status text,
  payment_status text,
  billing_status text,
  order_total_paise bigint,
  order_date timestamptz,
  item_count bigint
)
language plpgsql
security definer
stable
set search_path = ''
as $$
begin
  if auth.uid() is null or not private.has_store_permission(p_store_id, 'customers.read') then
    raise exception 'You do not have permission to view this store customer history';
  end if;

  return query
  select so.id, so.order_number, so.status, so.payment_status, so.billing_status,
    coalesce(so.billed_total_paise, so.grand_total_paise), so.created_at,
    count(oi.id)::bigint
  from public.store_orders so
  left join public.store_order_items oi on oi.store_order_id = so.id and oi.store_id = so.store_id
  where so.store_id = p_store_id and so.customer_id = p_customer_id
  group by so.id
  order by so.created_at desc
  limit 20;
end;
$$;

create or replace function public.save_lokli_store_customer_profile(
  p_store_id uuid,
  p_customer_id uuid,
  p_tags text[] default '{}',
  p_internal_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_tags text[];
begin
  if auth.uid() is null or not private.has_store_permission(p_store_id, 'customers.read') then
    raise exception 'You do not have permission to update store customer notes';
  end if;
  if not exists (
    select 1 from public.store_orders so
    where so.store_id = p_store_id and so.customer_id = p_customer_id
  ) then
    raise exception 'Customer has no order history with this store';
  end if;
  if not exists (
    select 1 from public.profiles p
    where p.id = p_customer_id and p.role = 'customer' and p.account_status = 'active'
  ) then
    raise exception 'Active Lokli customer not found';
  end if;
  if p_internal_notes is not null and char_length(p_internal_notes) > 2000 then
    raise exception 'Internal notes must be 2,000 characters or fewer';
  end if;

  select coalesce(array_agg(distinct btrim(tag)), '{}'::text[])
  into v_tags
  from unnest(coalesce(p_tags, '{}'::text[])) as tag
  where btrim(tag) <> '';
  if cardinality(v_tags) > 10 or exists (select 1 from unnest(v_tags) t where char_length(t) > 32) then
    raise exception 'Use up to 10 tags, each 32 characters or fewer';
  end if;

  insert into public.store_customer_relationships
    (store_id, customer_id, tags, internal_notes, created_by, updated_by)
  values
    (p_store_id, p_customer_id, v_tags, nullif(btrim(p_internal_notes), ''), auth.uid(), auth.uid())
  on conflict (store_id, customer_id) do update
    set tags = excluded.tags, internal_notes = excluded.internal_notes,
        updated_by = auth.uid(), updated_at = now()
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.get_lokli_store_customers(uuid) from public, anon;
revoke all on function public.get_lokli_store_customer_orders(uuid,uuid) from public, anon;
revoke all on function public.save_lokli_store_customer_profile(uuid,uuid,text[],text) from public, anon;
grant execute on function public.get_lokli_store_customers(uuid) to authenticated;
grant execute on function public.get_lokli_store_customer_orders(uuid,uuid) to authenticated;
grant execute on function public.save_lokli_store_customer_profile(uuid,uuid,text[],text) to authenticated;
