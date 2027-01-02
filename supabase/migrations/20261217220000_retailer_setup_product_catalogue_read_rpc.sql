-- Read only the caller's own retailer product catalogue during store setup.
-- Does not grant inventory, sales, POS, order, payment, or publication permissions.

create or replace function public.get_lokli_retailer_setup_products_v1(p_store_id uuid)
returns table (
  id uuid,
  title text,
  brand_name text,
  category_id uuid,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $function$
  select p.id, p.title, p.brand_name, p.category_id, p.created_at
  from public.products p
  join public.stores s on s.id = p.owner_store_id
  join public.organizations o on o.id = s.organization_id
  where (select auth.uid()) is not null
    and p.owner_store_id = p_store_id
    and p.status = 'active'
    and o.organization_type = 'retailer'
    and o.status in ('pending', 'active')
    and s.status in ('draft', 'active')
    and (
      private.has_store_role(p_store_id, array['owner','admin']::text[])
      or private.has_org_role(o.id, array['owner','admin']::text[])
    )
  order by p.created_at desc, p.id;
$function$;

revoke all on function public.get_lokli_retailer_setup_products_v1(uuid) from public, anon;
grant execute on function public.get_lokli_retailer_setup_products_v1(uuid) to authenticated;
