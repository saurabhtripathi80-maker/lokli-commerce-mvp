-- Manufacturer direct-to-retailer programme.
-- Manufacturer organisations reuse the existing supplier organisation identity so retailer procurement,
-- trade terms and purchase-order workflows remain compatible; the manufacturer profile is a distinct role.
create table if not exists private.manufacturer_profiles (
  organization_id uuid primary key references public.organizations(id) on delete restrict,
  brand_name text not null,
  contact_name text,
  contact_email text,
  contact_phone text,
  address_line text,
  city text,
  state text,
  postal_code text,
  onboarding_status text not null default 'approved'
    check (onboarding_status in ('pending','approved','suspended')),
  delivery_frequency text not null default 'weekly'
    check (delivery_frequency in ('daily','weekly','monthly')),
  delivery_days text[] not null default '{}',
  etd_window text,
  payment_mode text not null default 'cash'
    check (payment_mode in ('cash','credit')),
  credit_days integer not null default 0 check (credit_days between 0 and 365),
  credit_limit_paise bigint not null default 0 check (credit_limit_paise >= 0),
  sampling_available boolean not null default false,
  quality_certified boolean not null default false,
  quality_certificate_name text,
  quality_certificate_reference text,
  quality_certificate_valid_until date,
  is_emerging_brand boolean not null default true,
  is_lokli_promoted boolean not null default false,
  notes text,
  created_by uuid not null references auth.users(id),
  updated_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (payment_mode <> 'credit' or (credit_days > 0 and credit_limit_paise > 0))
);

create index if not exists manufacturer_profiles_discovery_idx
  on private.manufacturer_profiles (onboarding_status, is_lokli_promoted, created_at desc);

create table if not exists public.manufacturer_product_listings (
  id uuid primary key default gen_random_uuid(),
  manufacturer_organization_id uuid not null references public.organizations(id) on delete restrict,
  product_id uuid not null references public.products(id) on delete restrict,
  sku_id uuid not null references public.product_skus(id) on delete restrict,
  wholesale_price_paise bigint not null check (wholesale_price_paise >= 0),
  minimum_order_quantity numeric(12,3) not null default 1 check (minimum_order_quantity > 0),
  availability_status text not null default 'active'
    check (availability_status in ('draft','active','paused')),
  is_newly_added boolean not null default true,
  published_at timestamptz,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (manufacturer_organization_id, sku_id)
);

create index if not exists manufacturer_product_discovery_idx
  on public.manufacturer_product_listings (availability_status, published_at desc);

create table if not exists private.manufacturer_offers (
  id uuid primary key default gen_random_uuid(),
  manufacturer_organization_id uuid not null references public.organizations(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 3 and 160),
  description text,
  discount_type text not null check (discount_type in ('percentage','fixed')),
  discount_value numeric(12,2) not null check (discount_value > 0),
  minimum_order_value_paise bigint not null default 0 check (minimum_order_value_paise >= 0),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'draft' check (status in ('draft','active','paused','expired')),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at),
  check (discount_type <> 'percentage' or discount_value <= 100)
);

create index if not exists manufacturer_offers_discovery_idx
  on private.manufacturer_offers (status, starts_at, ends_at);

create table if not exists private.manufacturer_sample_requests (
  id uuid primary key default gen_random_uuid(),
  manufacturer_organization_id uuid not null references public.organizations(id) on delete restrict,
  retailer_organization_id uuid not null references public.organizations(id) on delete restrict,
  product_id uuid not null references public.products(id) on delete restrict,
  sku_id uuid not null references public.product_skus(id) on delete restrict,
  quantity numeric(12,3) not null default 1 check (quantity > 0),
  status text not null default 'requested'
    check (status in ('requested','approved','rejected','dispatched','received','cancelled')),
  retailer_note text,
  manufacturer_note text,
  requested_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists manufacturer_sample_requests_admin_idx
  on private.manufacturer_sample_requests (manufacturer_organization_id, status, created_at desc);

revoke all on private.manufacturer_profiles from public, anon, authenticated;
revoke all on public.manufacturer_product_listings from public, anon, authenticated;
alter table public.manufacturer_product_listings enable row level security;
revoke all on private.manufacturer_offers from public, anon, authenticated;
revoke all on private.manufacturer_sample_requests from public, anon, authenticated;

create or replace function public.admin_create_lokli_manufacturer(
  p_brand_name text,
  p_legal_name text default null,
  p_gstin text default null,
  p_contact_name text default null,
  p_contact_email text default null,
  p_contact_phone text default null,
  p_address_line text default null,
  p_city text default null,
  p_state text default null,
  p_postal_code text default null,
  p_delivery_frequency text default 'weekly',
  p_delivery_days text[] default '{}',
  p_etd_window text default null,
  p_payment_mode text default 'cash',
  p_credit_days integer default 0,
  p_credit_limit_paise bigint default 0,
  p_sampling_available boolean default false,
  p_quality_certified boolean default false,
  p_quality_certificate_name text default null,
  p_quality_certificate_reference text default null,
  p_quality_certificate_valid_until date default null,
  p_is_emerging_brand boolean default true,
  p_is_lokli_promoted boolean default false,
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_org_id uuid;
  v_name text := btrim(coalesce(p_brand_name,''));
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
  if not exists (
    select 1 from private.company_admin_grants g
    where g.user_id=v_actor and g.grant_status='active'
      and (g.staff_role='super_admin' or g.permissions @> array['platform.manage']::text[])
  ) then raise exception 'Company Admin manufacturer management permission required' using errcode='42501'; end if;
  if char_length(v_name) not between 2 and 120 then raise exception 'Brand name must be between 2 and 120 characters' using errcode='22023'; end if;
  if p_delivery_frequency not in ('daily','weekly','monthly') then raise exception 'Invalid delivery frequency' using errcode='22023'; end if;
  if p_payment_mode not in ('cash','credit') then raise exception 'Invalid payment mode' using errcode='22023'; end if;
  if p_payment_mode='credit' and (coalesce(p_credit_days,0)<=0 or coalesce(p_credit_limit_paise,0)<=0) then
    raise exception 'Credit terms require positive credit days and credit limit' using errcode='22023';
  end if;

  insert into public.organizations(name,organization_type,legal_name,gstin,status,created_by)
  values(v_name,'supplier',nullif(btrim(coalesce(p_legal_name,'')),''),nullif(upper(btrim(coalesce(p_gstin,''))),''),'active',v_actor)
  returning id into v_org_id;

  insert into private.manufacturer_profiles(
    organization_id,brand_name,contact_name,contact_email,contact_phone,address_line,city,state,postal_code,
    onboarding_status,delivery_frequency,delivery_days,etd_window,payment_mode,credit_days,credit_limit_paise,
    sampling_available,quality_certified,quality_certificate_name,quality_certificate_reference,quality_certificate_valid_until,
    is_emerging_brand,is_lokli_promoted,notes,created_by,updated_by
  ) values (
    v_org_id,v_name,nullif(btrim(coalesce(p_contact_name,'')),''),nullif(lower(btrim(coalesce(p_contact_email,''))),''),nullif(btrim(coalesce(p_contact_phone,'')),''),
    nullif(btrim(coalesce(p_address_line,'')),''),nullif(btrim(coalesce(p_city,'')),''),nullif(btrim(coalesce(p_state,'')),''),nullif(btrim(coalesce(p_postal_code,'')),''),
    'approved',p_delivery_frequency,coalesce(p_delivery_days,'{}'),nullif(btrim(coalesce(p_etd_window,'')),''),p_payment_mode,
    coalesce(p_credit_days,0),coalesce(p_credit_limit_paise,0),coalesce(p_sampling_available,false),coalesce(p_quality_certified,false),
    nullif(btrim(coalesce(p_quality_certificate_name,'')),''),nullif(btrim(coalesce(p_quality_certificate_reference,'')),''),p_quality_certificate_valid_until,
    coalesce(p_is_emerging_brand,true),coalesce(p_is_lokli_promoted,false),nullif(btrim(coalesce(p_notes,'')),''),v_actor,v_actor
  );

  insert into private.company_admin_audit_events(actor_user_id,target_user_id,action,reason,before_state,after_state)
  values(v_actor,null,'company_admin.manufacturer_create','Manufacturer brand onboarded',null,
    jsonb_build_object('organization_id',v_org_id,'brand_name',v_name,'onboarding_status','approved','is_lokli_promoted',coalesce(p_is_lokli_promoted,false)));
  return v_org_id;
end;
$function$;

create or replace function public.admin_create_lokli_manufacturer_product(
  p_manufacturer_organization_id uuid,
  p_title text,
  p_brand_name text,
  p_category_id uuid default null,
  p_description text default null,
  p_sku_code text default null,
  p_barcode text default null,
  p_pack_size_label text default null,
  p_quantity_unit text default 'piece',
  p_pack_quantity numeric default 1,
  p_mrp_paise bigint default 0,
  p_wholesale_price_paise bigint default 0,
  p_gst_rate numeric default 0,
  p_hsn_code text default null,
  p_minimum_order_quantity numeric default 1
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_product_id uuid;
  v_sku_id uuid;
  v_sku_code text;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
  if not exists (
    select 1 from private.company_admin_grants g
    where g.user_id=v_actor and g.grant_status='active'
      and (g.staff_role='super_admin' or g.permissions @> array['platform.manage']::text[])
  ) then raise exception 'Company Admin manufacturer management permission required' using errcode='42501'; end if;
  if not exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=p_manufacturer_organization_id and mp.onboarding_status='approved') then
    raise exception 'Approved manufacturer profile not found' using errcode='22023';
  end if;
  if char_length(btrim(coalesce(p_title,''))) not between 2 and 180 then raise exception 'Product title is required' using errcode='22023'; end if;
  if char_length(btrim(coalesce(p_brand_name,''))) not between 2 and 120 then raise exception 'Brand name is required' using errcode='22023'; end if;
  if coalesce(p_mrp_paise,0)<0 or coalesce(p_wholesale_price_paise,0)<0 or coalesce(p_gst_rate,0)<0 or coalesce(p_gst_rate,0)>100 then
    raise exception 'Invalid price or GST values' using errcode='22023';
  end if;
  if coalesce(p_pack_quantity,0)<=0 or coalesce(p_minimum_order_quantity,0)<=0 then raise exception 'Pack and minimum order quantities must be positive' using errcode='22023'; end if;
  if p_category_id is not null and not exists(select 1 from public.product_categories pc where pc.id=p_category_id and pc.is_active) then
    raise exception 'Selected product category is not active' using errcode='22023';
  end if;

  insert into public.products(category_id,title,brand_name,description,status,owner_store_id)
  values(p_category_id,btrim(p_title),btrim(p_brand_name),nullif(btrim(coalesce(p_description,'')),''),'active',null)
  returning id into v_product_id;

  v_sku_code := coalesce(nullif(btrim(coalesce(p_sku_code,'')),''),'MFR-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,12)));
  insert into public.product_skus(product_id,sku_code,barcode,pack_size_label,quantity_unit,pack_quantity,mrp_paise,gst_rate,status,hsn_code)
  values(v_product_id,v_sku_code,nullif(btrim(coalesce(p_barcode,'')),''),nullif(btrim(coalesce(p_pack_size_label,'')),''),coalesce(nullif(btrim(coalesce(p_quantity_unit,'')),''),'piece'),p_pack_quantity,p_mrp_paise,p_gst_rate,'active',nullif(btrim(coalesce(p_hsn_code,'')),''))
  returning id into v_sku_id;

  insert into public.manufacturer_product_listings(
    manufacturer_organization_id,product_id,sku_id,wholesale_price_paise,minimum_order_quantity,
    availability_status,is_newly_added,published_at,created_by
  ) values(p_manufacturer_organization_id,v_product_id,v_sku_id,p_wholesale_price_paise,p_minimum_order_quantity,'active',true,now(),v_actor);

  insert into private.company_admin_audit_events(actor_user_id,target_user_id,action,reason,before_state,after_state)
  values(v_actor,null,'company_admin.manufacturer_product_create','Manufacturer product published to retailer discovery',null,
    jsonb_build_object('manufacturer_organization_id',p_manufacturer_organization_id,'product_id',v_product_id,'sku_id',v_sku_id,'title',btrim(p_title)));
  return v_product_id;
end;
$function$;

create or replace function public.admin_create_lokli_manufacturer_offer(
  p_manufacturer_organization_id uuid,
  p_title text,
  p_description text,
  p_discount_type text,
  p_discount_value numeric,
  p_minimum_order_value_paise bigint,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_publish boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare v_actor uuid:=auth.uid(); v_id uuid;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
  if not exists(select 1 from private.company_admin_grants g where g.user_id=v_actor and g.grant_status='active' and (g.staff_role='super_admin' or g.permissions @> array['platform.manage']::text[])) then
    raise exception 'Company Admin manufacturer management permission required' using errcode='42501';
  end if;
  if not exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=p_manufacturer_organization_id and mp.onboarding_status='approved') then
    raise exception 'Approved manufacturer profile not found' using errcode='22023';
  end if;
  insert into private.manufacturer_offers(manufacturer_organization_id,title,description,discount_type,discount_value,minimum_order_value_paise,starts_at,ends_at,status,created_by)
  values(p_manufacturer_organization_id,btrim(p_title),nullif(btrim(coalesce(p_description,'')),''),p_discount_type,p_discount_value,coalesce(p_minimum_order_value_paise,0),p_starts_at,p_ends_at,case when p_publish then 'active' else 'draft' end,v_actor)
  returning id into v_id;
  insert into private.company_admin_audit_events(actor_user_id,target_user_id,action,reason,before_state,after_state)
  values(v_actor,null,'company_admin.manufacturer_offer_create','Manufacturer retailer offer created',null,jsonb_build_object('offer_id',v_id,'manufacturer_organization_id',p_manufacturer_organization_id,'status',case when p_publish then 'active' else 'draft' end));
  return v_id;
end;
$function$;

create or replace function public.get_lokli_retailer_new_manufacturer_brands()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare v_actor uuid:=auth.uid(); v_rows jsonb;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
  if not exists(
    select 1 from public.organization_memberships m
    join public.organizations o on o.id=m.organization_id
    where m.user_id=v_actor and m.status='active' and o.organization_type='retailer' and o.status='active'
      and m.role=any(array['owner','admin','manager','staff']::text[])
  ) then raise exception 'Active retailer membership required' using errcode='42501'; end if;

  select coalesce(jsonb_agg(to_jsonb(row_data) order by row_data.is_lokli_promoted desc,row_data.created_at desc),'[]'::jsonb)
  into v_rows
  from (
    select mp.organization_id as manufacturer_organization_id,o.name as manufacturer_name,mp.brand_name,mp.city,mp.state,
      mp.delivery_frequency,mp.delivery_days,mp.etd_window,mp.payment_mode,mp.credit_days,mp.credit_limit_paise,
      mp.sampling_available,mp.quality_certified,mp.quality_certificate_name,mp.quality_certificate_valid_until,
      mp.is_emerging_brand,mp.is_lokli_promoted,mp.created_at,
      p.id as product_id,p.title,p.description,p.image_path,p.brand_name as product_brand,pc.name as category_name,
      sku.id as sku_id,sku.sku_code,sku.barcode,sku.pack_size_label,sku.quantity_unit,sku.pack_quantity,sku.mrp_paise,sku.gst_rate,
      mpl.wholesale_price_paise,mpl.minimum_order_quantity,mpl.is_newly_added,
      coalesce((select jsonb_agg(jsonb_build_object('id',off.id,'title',off.title,'description',off.description,'discount_type',off.discount_type,'discount_value',off.discount_value,'minimum_order_value_paise',off.minimum_order_value_paise,'starts_at',off.starts_at,'ends_at',off.ends_at) order by off.starts_at)
        from private.manufacturer_offers off where off.manufacturer_organization_id=mp.organization_id and off.status='active' and now() between off.starts_at and off.ends_at),'[]'::jsonb) as active_offers
    from private.manufacturer_profiles mp
    join public.organizations o on o.id=mp.organization_id
    join public.manufacturer_product_listings mpl on mpl.manufacturer_organization_id=mp.organization_id and mpl.availability_status='active'
    join public.products p on p.id=mpl.product_id and p.status='active' and p.owner_store_id is null
    join public.product_skus sku on sku.id=mpl.sku_id and sku.status='active'
    left join public.product_categories pc on pc.id=p.category_id
    where mp.onboarding_status='approved'
  ) row_data;
  return v_rows;
end;
$function$;

create or replace function public.retailer_request_manufacturer_sample(
  p_manufacturer_organization_id uuid,
  p_product_id uuid,
  p_sku_id uuid,
  p_quantity numeric default 1,
  p_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare v_actor uuid:=auth.uid(); v_retailer uuid; v_id uuid;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
  select m.organization_id into v_retailer
  from public.organization_memberships m join public.organizations o on o.id=m.organization_id
  where m.user_id=v_actor and m.status='active' and o.organization_type='retailer' and o.status='active'
    and m.role=any(array['owner','admin','manager']::text[])
  order by case m.role when 'owner' then 1 when 'admin' then 2 else 3 end limit 1;
  if v_retailer is null then raise exception 'Retailer owner, admin or manager access required' using errcode='42501'; end if;
  if coalesce(p_quantity,0)<=0 or p_quantity>100 then raise exception 'Sample quantity must be between 0 and 100' using errcode='22023'; end if;
  if not exists(select 1 from public.manufacturer_product_listings mpl join private.manufacturer_profiles mp on mp.organization_id=mpl.manufacturer_organization_id where mpl.manufacturer_organization_id=p_manufacturer_organization_id and mpl.product_id=p_product_id and mpl.sku_id=p_sku_id and mpl.availability_status='active' and mp.sampling_available and mp.onboarding_status='approved') then
    raise exception 'This manufacturer product is not available for sampling' using errcode='22023';
  end if;
  insert into private.manufacturer_sample_requests(manufacturer_organization_id,retailer_organization_id,product_id,sku_id,quantity,retailer_note,requested_by)
  values(p_manufacturer_organization_id,v_retailer,p_product_id,p_sku_id,p_quantity,nullif(btrim(coalesce(p_note,'')),''),v_actor)
  returning id into v_id;
  return v_id;
end;
$function$;

revoke all on function public.admin_create_lokli_manufacturer(text,text,text,text,text,text,text,text,text,text,text,text[],text,text,integer,bigint,boolean,boolean,text,text,date,boolean,boolean,text) from public,anon;
grant execute on function public.admin_create_lokli_manufacturer(text,text,text,text,text,text,text,text,text,text,text,text[],text,text,integer,bigint,boolean,boolean,text,text,date,boolean,boolean,text) to authenticated;
revoke all on function public.admin_create_lokli_manufacturer_product(uuid,text,text,uuid,text,text,text,text,text,numeric,bigint,bigint,numeric,text,numeric) from public,anon;
grant execute on function public.admin_create_lokli_manufacturer_product(uuid,text,text,uuid,text,text,text,text,text,numeric,bigint,bigint,numeric,text,numeric) to authenticated;
revoke all on function public.admin_create_lokli_manufacturer_offer(uuid,text,text,text,numeric,bigint,timestamptz,timestamptz,boolean) from public,anon;
grant execute on function public.admin_create_lokli_manufacturer_offer(uuid,text,text,text,numeric,bigint,timestamptz,timestamptz,boolean) to authenticated;
revoke all on function public.get_lokli_retailer_new_manufacturer_brands() from public,anon;
grant execute on function public.get_lokli_retailer_new_manufacturer_brands() to authenticated;
revoke all on function public.retailer_request_manufacturer_sample(uuid,uuid,uuid,numeric,text) from public,anon;
grant execute on function public.retailer_request_manufacturer_sample(uuid,uuid,uuid,numeric,text) to authenticated;
