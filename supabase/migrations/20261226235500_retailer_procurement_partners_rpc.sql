create or replace function public.list_lokli_retailer_procurement_partners_v1(p_store_id uuid)
returns table(
  id uuid,
  name text,
  legal_name text,
  gstin text,
  partner_type text
)
language plpgsql
stable
security definer
set search_path=''
as $function$
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode='42501';
  end if;
  if not private.has_store_permission(p_store_id,'inventory.adjust') then
    raise exception 'Purchasing permission required' using errcode='42501';
  end if;

  return query
  select distinct
    o.id,
    o.name::text,
    o.legal_name::text,
    o.gstin::text,
    case when mp.organization_id is not null then 'manufacturer' else 'supplier' end::text
  from public.stores s
  join public.retailer_supplier_relationships r
    on r.buyer_organization_id=s.organization_id
   and r.is_active
  join public.organizations o
    on o.id=r.supplier_organization_id
   and o.status='active'
  left join private.manufacturer_profiles mp
    on mp.organization_id=o.id
   and mp.onboarding_status='approved'
  where s.id=p_store_id
    and s.status='active'
    and (
      (o.organization_type='supplier' and mp.organization_id is null)
      or mp.organization_id is not null
    )
  order by o.name;
end;
$function$;

revoke all on function public.list_lokli_retailer_procurement_partners_v1(uuid) from public,anon;
grant execute on function public.list_lokli_retailer_procurement_partners_v1(uuid) to authenticated,service_role;
comment on function public.list_lokli_retailer_procurement_partners_v1(uuid) is
'Returns active supplier and approved manufacturer partners linked to an authorized retailer store for purchase-order creation. Manufacturer-only organisations stay out of the standard supplier directory.';
