-- Keep retailer supplier discovery scoped to the selected store's active supplier relationships.
-- This aligns Production's older global supplier directory with the stricter Dev contract.
create or replace function public.list_lokli_supplier_directory(p_store_id uuid)
returns table(id uuid, name text, legal_name text, gstin text)
language plpgsql
stable
security definer
set search_path = ''
as $function$
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if not private.has_store_permission(p_store_id, 'inventory.adjust') then
    raise exception 'Inventory adjustment permission required' using errcode = '42501';
  end if;

  return query
    select distinct o.id, o.name, o.legal_name, o.gstin
    from public.stores s
    join public.retailer_supplier_relationships r
      on r.buyer_organization_id = s.organization_id
     and r.is_active
    join public.organizations o
      on o.id = r.supplier_organization_id
    where s.id = p_store_id
      and s.status = 'active'
      and o.organization_type = 'supplier'
      and o.status = 'active'
      and not exists (
        select 1
        from private.manufacturer_profiles mp
        where mp.organization_id = o.id
      )
    order by o.name
    limit 250;
end;
$function$;

revoke all on function public.list_lokli_supplier_directory(uuid) from public, anon, service_role;
grant execute on function public.list_lokli_supplier_directory(uuid) to authenticated;
