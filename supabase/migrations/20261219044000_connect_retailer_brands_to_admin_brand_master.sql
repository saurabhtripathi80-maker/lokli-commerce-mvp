-- Keep the Admin brand master connected to brand names used by retailer-owned products.
-- This does not alter retailer stock, SKU, price or product ownership.

insert into public.product_brands(name)
select distinct btrim(p.brand_name)
from public.products p
where p.brand_name is not null
  and char_length(btrim(p.brand_name)) between 1 and 120
on conflict (normalized_name) do nothing;

create or replace function private.sync_product_brand_master()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if new.brand_name is not null and char_length(btrim(new.brand_name)) between 1 and 120 then
    insert into public.product_brands(name)
    values (btrim(new.brand_name))
    on conflict (normalized_name) do nothing;
  end if;
  return new;
end;
$function$;

revoke all on function private.sync_product_brand_master() from public, anon, authenticated;
drop trigger if exists products_sync_brand_master on public.products;
create trigger products_sync_brand_master
after insert or update of brand_name on public.products
for each row execute function private.sync_product_brand_master();

create or replace function public.admin_list_product_governance()
returns jsonb language plpgsql stable security definer set search_path = ''
as $function$
declare v_actor uuid := auth.uid();
begin
  if v_actor is null or not private.has_platform_dispute_permission(v_actor,'platform.read') then
    raise exception 'Company Admin platform read permission required' using errcode='42501';
  end if;
  return jsonb_build_object(
    'categories', coalesce((select jsonb_agg(jsonb_build_object(
      'id',c.id,'name',c.name,'slug',c.slug,'parent_id',c.parent_id,'is_active',c.is_active,
      'product_count',(select count(*)::int from public.products p where p.category_id=c.id)
    ) order by c.name) from public.product_categories c),'[]'::jsonb),
    'brands', coalesce((select jsonb_agg(jsonb_build_object(
      'id',b.id,'name',b.name,'is_active',b.is_active,
      'product_count',(select count(*)::int from public.products p where lower(btrim(coalesce(p.brand_name,'')))=b.normalized_name)
    ) order by b.name) from public.product_brands b),'[]'::jsonb),
    'suppliers', coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'name',o.name) order by o.name)
      from public.organizations o where lower(o.organization_type) in ('supplier','manufacturer')
        and lower(o.status)='active'),'[]'::jsonb),
    'products', coalesce((select jsonb_agg(jsonb_build_object(
      'id',p.id,'title',p.title,'brand_name',p.brand_name,'category_id',p.category_id,'owner_store_id',p.owner_store_id
    ) order by p.title)
      from public.products p where p.status <> 'archived'),'[]'::jsonb),
    'supplier_mappings', coalesce((select jsonb_agg(jsonb_build_object(
      'id',m.id,'supplier_organization_id',m.supplier_organization_id,'supplier_name',o.name,
      'supplier_product_name',m.supplier_product_name,'supplier_sku',m.supplier_sku,
      'lokli_product_id',m.lokli_product_id,'lokli_product_name',p.title,'status',m.status
    ) order by m.created_at desc) from public.supplier_product_catalogue_mappings m
      join public.organizations o on o.id=m.supplier_organization_id
      join public.products p on p.id=m.lokli_product_id),'[]'::jsonb),
    'confirmed_matches', coalesce((select jsonb_agg(jsonb_build_object(
      'id',m.id,'canonical_product_id',m.canonical_product_id,'matched_product_id',m.matched_product_id,
      'canonical_title',cp.title,'matched_title',mp.title,'reason',m.reason
    ) order by m.created_at desc) from private.product_catalogue_identity_matches m
      join public.products cp on cp.id=m.canonical_product_id
      join public.products mp on mp.id=m.matched_product_id
      where m.status='confirmed'),'[]'::jsonb)
  );
end;
$function$;

revoke all on function public.admin_list_product_governance() from public,anon;
grant execute on function public.admin_list_product_governance() to authenticated;
