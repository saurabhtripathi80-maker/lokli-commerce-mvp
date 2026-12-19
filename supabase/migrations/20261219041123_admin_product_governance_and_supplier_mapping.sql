-- Admin product governance: category and brand masters, duplicate identity review,
-- and supplier-to-catalogue mapping. Store-level price and stock are never modified.

create table if not exists public.product_brands (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  normalized_name text generated always as (lower(regexp_replace(btrim(name), '[[:space:]]+', ' ', 'g'))) stored,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint product_brands_name_nonblank check (char_length(btrim(name)) between 1 and 120),
  constraint product_brands_normalized_name_key unique (normalized_name)
);
alter table public.product_brands enable row level security;
revoke all on public.product_brands from public, anon, authenticated;
grant select on public.product_brands to anon, authenticated;
drop policy if exists product_brands_active_read on public.product_brands;
create policy product_brands_active_read on public.product_brands
  for select to anon, authenticated using (is_active = true);

create table if not exists public.supplier_product_catalogue_mappings (
  id uuid primary key default gen_random_uuid(),
  supplier_organization_id uuid not null references public.organizations(id) on delete restrict,
  supplier_product_name text not null,
  supplier_sku text,
  lokli_product_id uuid not null references public.products(id) on delete restrict,
  status text not null default 'active' check (status in ('active','inactive')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint supplier_mapping_name_nonblank check (char_length(btrim(supplier_product_name)) between 1 and 240)
);
create unique index if not exists supplier_product_mapping_supplier_sku_uidx
  on public.supplier_product_catalogue_mappings(supplier_organization_id, lower(btrim(supplier_sku)))
  where supplier_sku is not null and btrim(supplier_sku) <> '';
create index if not exists supplier_product_mapping_product_idx
  on public.supplier_product_catalogue_mappings(lokli_product_id);
alter table public.supplier_product_catalogue_mappings enable row level security;
revoke all on public.supplier_product_catalogue_mappings from public, anon, authenticated;

create table if not exists private.product_catalogue_identity_matches (
  id uuid primary key default gen_random_uuid(),
  canonical_product_id uuid not null references public.products(id) on delete restrict,
  matched_product_id uuid not null references public.products(id) on delete restrict,
  status text not null default 'confirmed' check (status in ('confirmed','rejected')),
  reason text not null,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  constraint product_identity_match_distinct check (canonical_product_id <> matched_product_id),
  constraint product_identity_match_pair_unique unique (canonical_product_id, matched_product_id)
);
alter table private.product_catalogue_identity_matches enable row level security;
revoke all on private.product_catalogue_identity_matches from public, anon, authenticated;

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
    'products', coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'title',p.title,'brand_name',p.brand_name,'owner_store_id',p.owner_store_id) order by p.title)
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

create or replace function public.admin_save_product_category(
  p_id uuid, p_name text, p_parent_id uuid, p_is_active boolean
) returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare v_actor uuid:=auth.uid(); v_row public.product_categories%rowtype; v_slug text;
begin
  if v_actor is null or not private.has_platform_dispute_permission(v_actor,'platform.catalog.manage') then
    raise exception 'Company Admin catalogue management permission required' using errcode='42501';
  end if;
  if p_name is null or char_length(btrim(p_name)) not between 1 and 100 then
    raise exception 'Category name must be between 1 and 100 characters' using errcode='22023';
  end if;
  if p_parent_id is not null and (p_id=p_parent_id or not exists(select 1 from public.product_categories where id=p_parent_id)) then
    raise exception 'Valid parent category required' using errcode='22023';
  end if;
  if exists(select 1 from public.product_categories c where lower(btrim(c.name))=lower(btrim(p_name))
      and c.parent_id is not distinct from p_parent_id and c.id is distinct from p_id) then
    raise exception 'A category with this name already exists under the selected parent' using errcode='23505';
  end if;
  v_slug:=trim(both '-' from regexp_replace(lower(btrim(p_name)),'[^a-z0-9]+','-','g'));
  if v_slug='' then v_slug:='category-'||substr(gen_random_uuid()::text,1,8); end if;
  if exists(select 1 from public.product_categories c where c.slug=v_slug and c.id is distinct from p_id) then
    v_slug:=v_slug||'-'||substr(gen_random_uuid()::text,1,8);
  end if;
  if p_id is null then
    insert into public.product_categories(name,slug,parent_id,is_active)
    values(btrim(p_name),v_slug,p_parent_id,coalesce(p_is_active,true)) returning * into v_row;
  else
    update public.product_categories set name=btrim(p_name),slug=v_slug,parent_id=p_parent_id,
      is_active=coalesce(p_is_active,true),updated_at=now()
      where id=p_id returning * into v_row;
    if not found then raise exception 'Category not found' using errcode='P0002'; end if;
  end if;
  insert into private.company_admin_audit_events(actor_user_id,action,reason,before_state,after_state)
  values(v_actor,'company_admin.product.category_saved','Category created or updated',
    null,jsonb_build_object('id',v_row.id,'name',v_row.name,'slug',v_row.slug,'parent_id',v_row.parent_id,'is_active',v_row.is_active));
  return jsonb_build_object('id',v_row.id,'name',v_row.name,'slug',v_row.slug,'parent_id',v_row.parent_id,'is_active',v_row.is_active);
end;
$function$;

create or replace function public.admin_save_product_brand(
  p_id uuid, p_name text, p_is_active boolean
) returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare v_actor uuid:=auth.uid(); v_row public.product_brands%rowtype;
begin
  if v_actor is null or not private.has_platform_dispute_permission(v_actor,'platform.catalog.manage') then
    raise exception 'Company Admin catalogue management permission required' using errcode='42501';
  end if;
  if p_name is null or char_length(btrim(p_name)) not between 1 and 120 then
    raise exception 'Brand name must be between 1 and 120 characters' using errcode='22023';
  end if;
  if p_id is null then
    insert into public.product_brands(name,is_active) values(btrim(p_name),coalesce(p_is_active,true)) returning * into v_row;
  else
    update public.product_brands set name=btrim(p_name),is_active=coalesce(p_is_active,true),updated_at=now()
      where id=p_id returning * into v_row;
    if not found then raise exception 'Brand not found' using errcode='P0002'; end if;
  end if;
  insert into private.company_admin_audit_events(actor_user_id,action,reason,before_state,after_state)
  values(v_actor,'company_admin.product.brand_saved','Brand created or updated',
    null,jsonb_build_object('id',v_row.id,'name',v_row.name,'is_active',v_row.is_active));
  return jsonb_build_object('id',v_row.id,'name',v_row.name,'is_active',v_row.is_active);
end;
$function$;

create or replace function public.admin_list_product_match_candidates(p_limit integer default 100)
returns jsonb language plpgsql stable security definer set search_path = ''
as $function$
declare v_actor uuid:=auth.uid();
begin
  if v_actor is null or not private.has_platform_dispute_permission(v_actor,'platform.read') then
    raise exception 'Company Admin platform read permission required' using errcode='42501';
  end if;
  return coalesce((
    select jsonb_agg(to_jsonb(g) order by g.listing_count desc)
    from (
      select lower(regexp_replace(btrim(p.title),'[[:space:]]+',' ','g')) normalized_title,
        lower(regexp_replace(btrim(coalesce(p.brand_name,'')),'[[:space:]]+',' ','g')) normalized_brand,
        min(p.title) product_title, min(coalesce(p.brand_name,'Unbranded')) brand_name,
        count(*)::int listing_count, count(distinct p.owner_store_id)::int store_count,
        jsonb_agg(jsonb_build_object('id',p.id,'title',p.title,'brand_name',p.brand_name,
          'store_id',p.owner_store_id,'store_name',s.name,'status',p.status) order by p.created_at) products
      from public.products p left join public.stores s on s.id=p.owner_store_id
      group by 1,2 having count(*)>1
    ) g
    limit greatest(1,least(coalesce(p_limit,100),200))
  ),'[]'::jsonb);
end;
$function$;

create or replace function public.admin_confirm_product_identity_match(
  p_canonical_product_id uuid,p_matched_product_id uuid,p_reason text
) returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare v_actor uuid:=auth.uid(); v_id uuid;
begin
  if v_actor is null or not private.has_platform_dispute_permission(v_actor,'platform.catalog.manage') then
    raise exception 'Company Admin catalogue management permission required' using errcode='42501';
  end if;
  if p_canonical_product_id is null or p_matched_product_id is null or p_canonical_product_id=p_matched_product_id
    or p_reason is null or char_length(btrim(p_reason))<5 then
    raise exception 'Choose two different products and provide a reason of at least 5 characters' using errcode='22023';
  end if;
  if not exists(select 1 from public.products where id=p_canonical_product_id)
    or not exists(select 1 from public.products where id=p_matched_product_id) then
    raise exception 'Both products must exist' using errcode='P0002';
  end if;
  insert into private.product_catalogue_identity_matches(canonical_product_id,matched_product_id,reason,created_by)
  values(p_canonical_product_id,p_matched_product_id,btrim(p_reason),v_actor)
  on conflict(canonical_product_id,matched_product_id) do update
    set status='confirmed',reason=excluded.reason,created_by=excluded.created_by,created_at=now()
  returning id into v_id;
  insert into private.company_admin_audit_events(actor_user_id,action,reason,before_state,after_state)
  values(v_actor,'company_admin.product.identity_match_confirmed',btrim(p_reason),null,
    jsonb_build_object('match_id',v_id,'canonical_product_id',p_canonical_product_id,'matched_product_id',p_matched_product_id));
  return jsonb_build_object('id',v_id,'status','confirmed');
end;
$function$;

create or replace function public.admin_save_supplier_product_mapping(
  p_id uuid,p_supplier_organization_id uuid,p_supplier_product_name text,
  p_supplier_sku text,p_lokli_product_id uuid,p_status text default 'active'
) returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare v_actor uuid:=auth.uid(); v_row public.supplier_product_catalogue_mappings%rowtype;
begin
  if v_actor is null or not private.has_platform_dispute_permission(v_actor,'platform.catalog.manage') then
    raise exception 'Company Admin catalogue management permission required' using errcode='42501';
  end if;
  if p_supplier_organization_id is null or p_lokli_product_id is null
    or p_supplier_product_name is null or char_length(btrim(p_supplier_product_name)) not between 1 and 240
    or p_status not in ('active','inactive') then
    raise exception 'Supplier, supplier product name, Lokli product and valid status are required' using errcode='22023';
  end if;
  if not exists(select 1 from public.organizations where id=p_supplier_organization_id and lower(organization_type) in ('supplier','manufacturer')) then
    raise exception 'Supplier organisation not found' using errcode='P0002';
  end if;
  if not exists(select 1 from public.products where id=p_lokli_product_id) then
    raise exception 'Lokli catalogue product not found' using errcode='P0002';
  end if;
  if p_id is null then
    insert into public.supplier_product_catalogue_mappings(supplier_organization_id,supplier_product_name,supplier_sku,lokli_product_id,status,created_by)
    values(p_supplier_organization_id,btrim(p_supplier_product_name),nullif(btrim(p_supplier_sku),''),p_lokli_product_id,p_status,v_actor)
    returning * into v_row;
  else
    update public.supplier_product_catalogue_mappings set supplier_organization_id=p_supplier_organization_id,
      supplier_product_name=btrim(p_supplier_product_name),supplier_sku=nullif(btrim(p_supplier_sku),''),
      lokli_product_id=p_lokli_product_id,status=p_status,updated_at=now()
      where id=p_id returning * into v_row;
    if not found then raise exception 'Supplier mapping not found' using errcode='P0002'; end if;
  end if;
  insert into private.company_admin_audit_events(actor_user_id,action,reason,before_state,after_state)
  values(v_actor,'company_admin.product.supplier_mapping_saved','Supplier catalogue product mapped to Lokli product',
    null,jsonb_build_object('id',v_row.id,'supplier_organization_id',v_row.supplier_organization_id,
      'supplier_product_name',v_row.supplier_product_name,'supplier_sku',v_row.supplier_sku,
      'lokli_product_id',v_row.lokli_product_id,'status',v_row.status));
  return jsonb_build_object('id',v_row.id,'status',v_row.status);
end;
$function$;

revoke all on function public.admin_list_product_governance() from public,anon;
revoke all on function public.admin_save_product_category(uuid,text,uuid,boolean) from public,anon;
revoke all on function public.admin_save_product_brand(uuid,text,boolean) from public,anon;
revoke all on function public.admin_list_product_match_candidates(integer) from public,anon;
revoke all on function public.admin_confirm_product_identity_match(uuid,uuid,text) from public,anon;
revoke all on function public.admin_save_supplier_product_mapping(uuid,uuid,text,text,uuid,text) from public,anon;
grant execute on function public.admin_list_product_governance() to authenticated;
grant execute on function public.admin_save_product_category(uuid,text,uuid,boolean) to authenticated;
grant execute on function public.admin_save_product_brand(uuid,text,boolean) to authenticated;
grant execute on function public.admin_list_product_match_candidates(integer) to authenticated;
grant execute on function public.admin_confirm_product_identity_match(uuid,uuid,text) to authenticated;
grant execute on function public.admin_save_supplier_product_mapping(uuid,uuid,text,text,uuid,text) to authenticated;
