create table if not exists private.platform_feedback (
  id uuid primary key default gen_random_uuid(),
  submitted_by uuid not null references auth.users(id) on delete cascade,
  source_workspace text not null check (source_workspace in ('customer','retailer','supplier')),
  category text not null check (category in ('product','store','delivery','payment','supplier','app','other')),
  rating smallint check (rating between 1 and 5),
  subject text not null check (char_length(btrim(subject)) between 5 and 160),
  message text not null check (char_length(btrim(message)) between 10 and 4000),
  status text not null default 'new' check (status in ('new','reviewing','resolved','dismissed')),
  assigned_admin_user_id uuid references auth.users(id) on delete set null,
  admin_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

revoke all on table private.platform_feedback from public, anon, authenticated;

create or replace function public.submit_lokli_platform_feedback(
  p_source_workspace text,
  p_category text,
  p_subject text,
  p_message text,
  p_rating smallint default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_id uuid;
begin
  if v_actor is null then
    raise exception 'Sign in before submitting feedback' using errcode = '28000';
  end if;
  if p_source_workspace not in ('customer','retailer','supplier') then
    raise exception 'Unsupported feedback workspace' using errcode = '22023';
  end if;
  if p_category not in ('product','store','delivery','payment','supplier','app','other') then
    raise exception 'Unsupported feedback category' using errcode = '22023';
  end if;
  if p_rating is not null and p_rating not between 1 and 5 then
    raise exception 'Rating must be between 1 and 5' using errcode = '22023';
  end if;
  insert into private.platform_feedback(submitted_by,source_workspace,category,rating,subject,message)
  values (v_actor,p_source_workspace,p_category,p_rating,btrim(p_subject),btrim(p_message))
  returning id into v_id;
  return v_id;
end;
$function$;

create or replace function public.list_lokli_company_admin_feedback(p_limit integer default 50)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_rows jsonb;
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if not exists (
    select 1 from private.company_admin_grants g
    where g.user_id=v_actor and g.grant_status='active'
      and (g.staff_role='super_admin' or g.permissions @> array['support.disputes.read']::text[])
  ) then
    raise exception 'Company Admin feedback read permission required' using errcode = '42501';
  end if;
  select coalesce(jsonb_agg(to_jsonb(f) order by f.created_at desc),'[]'::jsonb)
  into v_rows
  from (
    select id,submitted_by,source_workspace,category,rating,subject,message,status,
      assigned_admin_user_id,admin_note,created_at,updated_at
    from private.platform_feedback
    order by created_at desc
    limit greatest(1,least(coalesce(p_limit,50),200))
  ) f;
  return v_rows;
end;
$function$;

create or replace function public.admin_update_lokli_company_admin_feedback(
  p_feedback_id uuid,
  p_status text,
  p_admin_note text default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_before jsonb;
  v_after jsonb;
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if p_status not in ('new','reviewing','resolved','dismissed') then
    raise exception 'Unsupported feedback status' using errcode = '22023';
  end if;
  if not exists (
    select 1 from private.company_admin_grants g
    where g.user_id=v_actor and g.grant_status='active'
      and (g.staff_role='super_admin' or g.permissions @> array['support.disputes.manage']::text[])
  ) then
    raise exception 'Company Admin feedback management permission required' using errcode = '42501';
  end if;
  select to_jsonb(f) into v_before
  from private.platform_feedback f where f.id=p_feedback_id for update;
  if v_before is null then return false; end if;
  update private.platform_feedback
  set status=p_status, admin_note=nullif(btrim(coalesce(p_admin_note,'')),''),
      assigned_admin_user_id=v_actor, updated_at=now()
  where id=p_feedback_id;
  select to_jsonb(f) into v_after
  from private.platform_feedback f where f.id=p_feedback_id;
  insert into private.company_admin_audit_events(actor_user_id,target_user_id,action,reason,before_state,after_state)
  values (v_actor,null,'company_admin.feedback_update','Feedback triage status changed',v_before,v_after);
  return true;
end;
$function$;

revoke all on function public.submit_lokli_platform_feedback(text,text,text,text,smallint) from public,anon;
grant execute on function public.submit_lokli_platform_feedback(text,text,text,text,smallint) to authenticated;
revoke all on function public.list_lokli_company_admin_feedback(integer) from public,anon;
grant execute on function public.list_lokli_company_admin_feedback(integer) to authenticated;
revoke all on function public.admin_update_lokli_company_admin_feedback(uuid,text,text) from public,anon;
grant execute on function public.admin_update_lokli_company_admin_feedback(uuid,text,text) to authenticated;


-- Manufacturer direct-to-retailer programme.
-- Manufacturer identity reuses supplier organisation IDs so existing retailer procurement and trade-term
-- workflows remain compatible. Manufacturer-specific data is kept in a dedicated profile and listings.
create table if not exists private.manufacturer_profiles (
 organization_id uuid primary key references public.organizations(id) on delete restrict,
 brand_name text not null, contact_name text, contact_email text, contact_phone text, address_line text, city text, state text, postal_code text,
 onboarding_status text not null default 'approved' check (onboarding_status in ('pending','approved','suspended')),
 delivery_frequency text not null default 'weekly' check (delivery_frequency in ('daily','weekly','monthly')),
 delivery_days text[] not null default '{}', etd_window text,
 payment_mode text not null default 'cash' check (payment_mode in ('cash','credit')),
 credit_days integer not null default 0 check (credit_days between 0 and 90),
 credit_limit_paise bigint not null default 0 check (credit_limit_paise >= 0),
 sampling_available boolean not null default false, quality_certified boolean not null default false,
 quality_certificate_name text, quality_certificate_reference text, quality_certificate_valid_until date,
 is_emerging_brand boolean not null default true, is_lokli_promoted boolean not null default false, notes text,
 created_by uuid not null references auth.users(id), updated_by uuid not null references auth.users(id),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 check (payment_mode <> 'credit' or (credit_days > 0 and credit_limit_paise > 0))
);
create index if not exists manufacturer_profiles_discovery_idx on private.manufacturer_profiles(onboarding_status,is_lokli_promoted,created_at desc);
create unique index if not exists manufacturer_profiles_brand_name_uidx on private.manufacturer_profiles (lower(brand_name));

create table if not exists public.manufacturer_product_listings (
 id uuid primary key default gen_random_uuid(), manufacturer_organization_id uuid not null references public.organizations(id) on delete restrict,
 product_id uuid not null references public.products(id) on delete restrict, sku_id uuid not null references public.product_skus(id) on delete restrict,
 wholesale_price_paise bigint not null check (wholesale_price_paise >= 0),
 minimum_order_quantity numeric(12,3) not null default 1 check (minimum_order_quantity > 0),
 availability_status text not null default 'active' check (availability_status in ('draft','active','paused')),
 is_newly_added boolean not null default true, published_at timestamptz,
 created_by uuid not null references auth.users(id), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique (manufacturer_organization_id,sku_id)
);
create index if not exists manufacturer_product_discovery_idx on public.manufacturer_product_listings(availability_status,published_at desc);
alter table public.manufacturer_product_listings enable row level security;
revoke all on public.manufacturer_product_listings from public,anon,authenticated;

create table if not exists private.manufacturer_offers (
 id uuid primary key default gen_random_uuid(), manufacturer_organization_id uuid not null references public.organizations(id) on delete cascade,
 title text not null check(char_length(btrim(title)) between 3 and 160), description text,
 discount_type text not null check(discount_type in ('percentage','fixed')), discount_value numeric(12,2) not null check(discount_value>0),
 minimum_order_value_paise bigint not null default 0 check(minimum_order_value_paise>=0),
 starts_at timestamptz not null, ends_at timestamptz not null,
 status text not null default 'draft' check(status in ('draft','active','paused','expired')),
 created_by uuid not null references auth.users(id), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 check(ends_at>starts_at), check(discount_type<>'percentage' or discount_value<=100)
);
create index if not exists manufacturer_offers_discovery_idx on private.manufacturer_offers(status,starts_at,ends_at);

create table if not exists private.manufacturer_sample_requests (
 id uuid primary key default gen_random_uuid(), manufacturer_organization_id uuid not null references public.organizations(id) on delete restrict,
 retailer_organization_id uuid not null references public.organizations(id) on delete restrict,
 product_id uuid not null references public.products(id) on delete restrict, sku_id uuid not null references public.product_skus(id) on delete restrict,
 quantity numeric(12,3) not null default 1 check(quantity>0),
 status text not null default 'requested' check(status in ('requested','approved','rejected','dispatched','received','cancelled')),
 retailer_note text, manufacturer_note text, requested_by uuid not null references auth.users(id),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists manufacturer_sample_requests_admin_idx on private.manufacturer_sample_requests(manufacturer_organization_id,status,created_at desc);
revoke all on private.manufacturer_profiles from public,anon,authenticated;
revoke all on private.manufacturer_offers from public,anon,authenticated;
revoke all on private.manufacturer_sample_requests from public,anon,authenticated;

create or replace function public.admin_create_lokli_manufacturer(
 p_brand_name text,p_legal_name text default null,p_gstin text default null,p_contact_name text default null,p_contact_email text default null,p_contact_phone text default null,
 p_address_line text default null,p_city text default null,p_state text default null,p_postal_code text default null,p_delivery_frequency text default 'weekly',
 p_delivery_days text[] default '{}',p_etd_window text default null,p_payment_mode text default 'cash',p_credit_days integer default 0,p_credit_limit_paise bigint default 0,
 p_sampling_available boolean default false,p_quality_certified boolean default false,p_quality_certificate_name text default null,p_quality_certificate_reference text default null,
 p_quality_certificate_valid_until date default null,p_is_emerging_brand boolean default true,p_is_lokli_promoted boolean default false,p_notes text default null
) returns uuid language plpgsql security definer set search_path='' as $function$
declare v_actor uuid:=auth.uid(); v_org_id uuid; v_name text:=btrim(coalesce(p_brand_name,''));
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 if not exists(select 1 from private.company_admin_grants g where g.user_id=v_actor and g.grant_status='active' and (g.staff_role='super_admin' or g.permissions @> array['platform.manage']::text[])) then raise exception 'Company Admin manufacturer management permission required' using errcode='42501'; end if;
 if char_length(v_name) not between 2 and 120 then raise exception 'Brand name must be between 2 and 120 characters' using errcode='22023'; end if;
 if p_delivery_frequency not in ('daily','weekly','monthly') then raise exception 'Invalid delivery frequency' using errcode='22023'; end if;
 if p_payment_mode not in ('cash','credit') then raise exception 'Invalid payment mode' using errcode='22023'; end if;
 if p_payment_mode='credit' and (coalesce(p_credit_days,0)<=0 or coalesce(p_credit_limit_paise,0)<=0) then raise exception 'Credit terms require positive credit days and credit limit' using errcode='22023'; end if;
 insert into public.organizations(name,organization_type,legal_name,gstin,status,created_by)
 values(v_name,'supplier',nullif(btrim(coalesce(p_legal_name,'')),''),nullif(upper(btrim(coalesce(p_gstin,''))),''),'active',v_actor)
 returning id into v_org_id;
 insert into private.manufacturer_profiles(organization_id,brand_name,contact_name,contact_email,contact_phone,address_line,city,state,postal_code,onboarding_status,delivery_frequency,delivery_days,etd_window,payment_mode,credit_days,credit_limit_paise,sampling_available,quality_certified,quality_certificate_name,quality_certificate_reference,quality_certificate_valid_until,is_emerging_brand,is_lokli_promoted,notes,created_by,updated_by)
 values(v_org_id,v_name,nullif(btrim(coalesce(p_contact_name,'')),''),nullif(lower(btrim(coalesce(p_contact_email,''))),''),nullif(btrim(coalesce(p_contact_phone,'')),''),nullif(btrim(coalesce(p_address_line,'')),''),nullif(btrim(coalesce(p_city,'')),''),nullif(btrim(coalesce(p_state,'')),''),nullif(btrim(coalesce(p_postal_code,'')),''),'approved',p_delivery_frequency,coalesce(p_delivery_days,'{}'),nullif(btrim(coalesce(p_etd_window,'')),''),p_payment_mode,coalesce(p_credit_days,0),coalesce(p_credit_limit_paise,0),coalesce(p_sampling_available,false),coalesce(p_quality_certified,false),nullif(btrim(coalesce(p_quality_certificate_name,'')),''),nullif(btrim(coalesce(p_quality_certificate_reference,'')),''),p_quality_certificate_valid_until,coalesce(p_is_emerging_brand,true),coalesce(p_is_lokli_promoted,false),nullif(btrim(coalesce(p_notes,'')),''),v_actor,v_actor);
 insert into private.company_admin_audit_events(actor_user_id,target_user_id,action,reason,before_state,after_state)
 values(v_actor,null,'company_admin.manufacturer_create','Manufacturer brand onboarded',null,jsonb_build_object('organization_id',v_org_id,'brand_name',v_name,'onboarding_status','approved','is_lokli_promoted',coalesce(p_is_lokli_promoted,false)));
 return v_org_id;
end;$function$;

create or replace function public.admin_create_lokli_manufacturer_product(
 p_manufacturer_organization_id uuid,p_title text,p_brand_name text,p_category_id uuid default null,p_description text default null,p_sku_code text default null,
 p_barcode text default null,p_pack_size_label text default null,p_quantity_unit text default 'piece',p_pack_quantity numeric default 1,p_mrp_paise bigint default 0,
 p_wholesale_price_paise bigint default 0,p_gst_rate numeric default 0,p_hsn_code text default null,p_minimum_order_quantity numeric default 1
) returns uuid language plpgsql security definer set search_path='' as $function$
declare v_actor uuid:=auth.uid(); v_product_id uuid; v_sku_id uuid; v_sku_code text;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 if not exists(select 1 from private.company_admin_grants g where g.user_id=v_actor and g.grant_status='active' and (g.staff_role='super_admin' or g.permissions @> array['platform.manage']::text[])) then raise exception 'Company Admin manufacturer management permission required' using errcode='42501'; end if;
 if not exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=p_manufacturer_organization_id and mp.onboarding_status='approved') then raise exception 'Approved manufacturer profile not found' using errcode='22023'; end if;
 if char_length(btrim(coalesce(p_title,''))) not between 2 and 180 or char_length(btrim(coalesce(p_brand_name,''))) not between 2 and 120 then raise exception 'Product title and brand name are required' using errcode='22023'; end if;
 if coalesce(p_mrp_paise,0)<0 or coalesce(p_wholesale_price_paise,0)<0 or coalesce(p_gst_rate,0)<0 or coalesce(p_gst_rate,0)>100 then raise exception 'Invalid price or GST values' using errcode='22023'; end if;
 if coalesce(p_pack_quantity,0)<=0 or coalesce(p_minimum_order_quantity,0)<=0 then raise exception 'Pack and minimum order quantities must be positive' using errcode='22023'; end if;
 if p_category_id is not null and not exists(select 1 from public.product_categories pc where pc.id=p_category_id and pc.is_active) then raise exception 'Selected product category is not active' using errcode='22023'; end if;
 insert into public.products(category_id,title,brand_name,description,status,owner_store_id) values(p_category_id,btrim(p_title),btrim(p_brand_name),nullif(btrim(coalesce(p_description,'')),''),'active',null) returning id into v_product_id;
 v_sku_code:=coalesce(nullif(btrim(coalesce(p_sku_code,'')),''),'MFR-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,12)));
 insert into public.product_skus(product_id,sku_code,barcode,pack_size_label,quantity_unit,pack_quantity,mrp_paise,gst_rate,status,hsn_code)
 values(v_product_id,v_sku_code,nullif(btrim(coalesce(p_barcode,'')),''),nullif(btrim(coalesce(p_pack_size_label,'')),''),coalesce(nullif(btrim(coalesce(p_quantity_unit,'')),''),'piece'),p_pack_quantity,p_mrp_paise,p_gst_rate,'active',nullif(btrim(coalesce(p_hsn_code,'')),'')) returning id into v_sku_id;
 insert into public.manufacturer_product_listings(manufacturer_organization_id,product_id,sku_id,wholesale_price_paise,minimum_order_quantity,availability_status,is_newly_added,published_at,created_by)
 values(p_manufacturer_organization_id,v_product_id,v_sku_id,p_wholesale_price_paise,p_minimum_order_quantity,'active',true,now(),v_actor);
 insert into private.company_admin_audit_events(actor_user_id,target_user_id,action,reason,before_state,after_state)
 values(v_actor,null,'company_admin.manufacturer_product_create','Manufacturer product published to retailer discovery',null,jsonb_build_object('manufacturer_organization_id',p_manufacturer_organization_id,'product_id',v_product_id,'sku_id',v_sku_id,'title',btrim(p_title)));
 return v_product_id;
end;$function$;

create or replace function public.admin_create_lokli_manufacturer_offer(
 p_manufacturer_organization_id uuid,p_title text,p_description text,p_discount_type text,p_discount_value numeric,p_minimum_order_value_paise bigint,
 p_starts_at timestamptz,p_ends_at timestamptz,p_publish boolean default false
) returns uuid language plpgsql security definer set search_path='' as $function$
declare v_actor uuid:=auth.uid(); v_id uuid;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 if not exists(select 1 from private.company_admin_grants g where g.user_id=v_actor and g.grant_status='active' and (g.staff_role='super_admin' or g.permissions @> array['platform.manage']::text[])) then raise exception 'Company Admin manufacturer management permission required' using errcode='42501'; end if;
 if not exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=p_manufacturer_organization_id and mp.onboarding_status='approved') then raise exception 'Approved manufacturer profile not found' using errcode='22023'; end if;
 insert into private.manufacturer_offers(manufacturer_organization_id,title,description,discount_type,discount_value,minimum_order_value_paise,starts_at,ends_at,status,created_by)
 values(p_manufacturer_organization_id,btrim(p_title),nullif(btrim(coalesce(p_description,'')),''),p_discount_type,p_discount_value,coalesce(p_minimum_order_value_paise,0),p_starts_at,p_ends_at,case when p_publish then 'active' else 'draft' end,v_actor)
 returning id into v_id;
 insert into private.company_admin_audit_events(actor_user_id,target_user_id,action,reason,before_state,after_state)
 values(v_actor,null,'company_admin.manufacturer_offer_create','Manufacturer retailer offer created',null,jsonb_build_object('offer_id',v_id,'manufacturer_organization_id',p_manufacturer_organization_id,'status',case when p_publish then 'active' else 'draft' end));
 return v_id;
end;$function$;

create or replace function public.list_lokli_company_admin_manufacturers(p_limit integer default 100)
returns jsonb language plpgsql stable security definer set search_path='' as $function$
declare v_actor uuid:=auth.uid(); v_rows jsonb;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 if not exists(select 1 from private.company_admin_grants g where g.user_id=v_actor and g.grant_status='active' and (g.staff_role='super_admin' or g.permissions @> array['platform.read']::text[])) then raise exception 'Company Admin platform read permission required' using errcode='42501'; end if;
 select coalesce(jsonb_agg(to_jsonb(m) order by m.created_at desc),'[]'::jsonb) into v_rows from (
  select o.id,o.name,o.legal_name,o.gstin,o.status,mp.brand_name,mp.contact_name,mp.contact_email,mp.contact_phone,mp.address_line,mp.city,mp.state,mp.postal_code,
   mp.onboarding_status,mp.delivery_frequency,mp.delivery_days,mp.etd_window,mp.payment_mode,mp.credit_days,mp.credit_limit_paise,
   mp.sampling_available,mp.quality_certified,mp.quality_certificate_name,mp.quality_certificate_reference,mp.quality_certificate_valid_until,
   mp.is_emerging_brand,mp.is_lokli_promoted,mp.notes,mp.created_at,
   (select count(*)::int from public.manufacturer_product_listings mpl where mpl.manufacturer_organization_id=o.id) as product_count,
   (select count(*)::int from private.manufacturer_sample_requests sr where sr.manufacturer_organization_id=o.id and sr.status='requested') as pending_sample_requests,
   coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'title',p.title,'brand_name',p.brand_name,'sku_id',sku.id,'sku_code',sku.sku_code,'pack_size_label',sku.pack_size_label,'mrp_paise',sku.mrp_paise,'wholesale_price_paise',mpl.wholesale_price_paise,'minimum_order_quantity',mpl.minimum_order_quantity,'status',mpl.availability_status) order by p.title)
    from public.manufacturer_product_listings mpl join public.products p on p.id=mpl.product_id join public.product_skus sku on sku.id=mpl.sku_id where mpl.manufacturer_organization_id=o.id),'[]'::jsonb) as products,
   coalesce((select jsonb_agg(jsonb_build_object('id',off.id,'title',off.title,'status',off.status,'discount_type',off.discount_type,'discount_value',off.discount_value,'starts_at',off.starts_at,'ends_at',off.ends_at) order by off.created_at desc)
    from private.manufacturer_offers off where off.manufacturer_organization_id=o.id),'[]'::jsonb) as offers
  from private.manufacturer_profiles mp join public.organizations o on o.id=mp.organization_id
  order by mp.created_at desc limit greatest(1,least(coalesce(p_limit,100),250))
 ) m;
 return v_rows;
end;$function$;

create or replace function public.get_lokli_retailer_new_manufacturer_brands()
returns jsonb language plpgsql stable security definer set search_path='' as $function$
declare v_actor uuid:=auth.uid(); v_rows jsonb;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 if not exists(select 1 from public.organization_memberships m join public.organizations o on o.id=m.organization_id where m.user_id=v_actor and m.status='active' and o.organization_type='retailer' and o.status='active' and m.role=any(array['owner','admin','manager','staff']::text[])) then raise exception 'Active retailer membership required' using errcode='42501'; end if;
 select coalesce(jsonb_agg(to_jsonb(row_data) order by row_data.is_lokli_promoted desc,row_data.created_at desc),'[]'::jsonb) into v_rows
 from (
  select mp.organization_id as manufacturer_organization_id,o.name as manufacturer_name,mp.brand_name,mp.city,mp.state,
   mp.delivery_frequency,mp.delivery_days,mp.etd_window,mp.payment_mode,mp.credit_days,mp.credit_limit_paise,
   mp.sampling_available,mp.quality_certified,mp.quality_certificate_name,mp.quality_certificate_valid_until,
   mp.is_emerging_brand,mp.is_lokli_promoted,mp.created_at,p.id as product_id,p.title,p.description,p.image_path,p.brand_name as product_brand,
   pc.name as category_name,sku.id as sku_id,sku.sku_code,sku.barcode,sku.pack_size_label,sku.quantity_unit,sku.pack_quantity,sku.mrp_paise,sku.gst_rate,
   mpl.wholesale_price_paise,mpl.minimum_order_quantity,mpl.is_newly_added,
   coalesce((select jsonb_agg(jsonb_build_object('id',off.id,'title',off.title,'description',off.description,'discount_type',off.discount_type,'discount_value',off.discount_value,'minimum_order_value_paise',off.minimum_order_value_paise,'starts_at',off.starts_at,'ends_at',off.ends_at) order by off.starts_at)
    from private.manufacturer_offers off where off.manufacturer_organization_id=mp.organization_id and off.status='active' and now() between off.starts_at and off.ends_at),'[]'::jsonb) as active_offers
  from private.manufacturer_profiles mp join public.organizations o on o.id=mp.organization_id
  left join public.manufacturer_product_listings mpl on mpl.manufacturer_organization_id=mp.organization_id and mpl.availability_status='active'
  left join public.products p on p.id=mpl.product_id and p.status='active' and p.owner_store_id is null
  left join public.product_skus sku on sku.id=mpl.sku_id and sku.status='active'
  left join public.product_categories pc on pc.id=p.category_id
  where mp.onboarding_status='approved'
 ) row_data;
 return v_rows;
end;$function$;

create or replace function public.get_lokli_promoted_emerging_brands()
returns jsonb language sql stable security definer set search_path='' as $function$
 select coalesce(jsonb_agg(jsonb_build_object(
  'manufacturer_organization_id',mp.organization_id,'brand_name',mp.brand_name,'city',mp.city,
  'quality_certified',mp.quality_certified,'quality_certificate_name',mp.quality_certificate_name,
  'product_id',p.id,'title',p.title,'description',p.description,'image_path',p.image_path,'category_name',pc.name
 ) order by mp.created_at desc,p.title),'[]'::jsonb)
 from private.manufacturer_profiles mp
 join public.manufacturer_product_listings mpl on mpl.manufacturer_organization_id=mp.organization_id and mpl.availability_status='active'
 join public.products p on p.id=mpl.product_id and p.status='active' and p.owner_store_id is null
 left join public.product_categories pc on pc.id=p.category_id
 where mp.onboarding_status='approved' and mp.is_emerging_brand and mp.is_lokli_promoted;
$function$;


-- Manufacturer profiles are shown in the dedicated Newly Added Brands panel, not the distributor list.
create or replace function public.get_lokli_retailer_suppliers(p_store_id uuid)
returns table(
 supplier_organization_id uuid,supplier_name text,legal_name text,gstin text,supplier_status text,
 relationship_id uuid,contact_name text,contact_phone text,contact_email text,supplier_address text,
 payment_terms_days integer,internal_notes text,is_preferred boolean,relationship_active boolean,
 purchase_order_count bigint,purchase_value_paise bigint,open_po_count bigint,dispatched_po_count bigint,received_po_count bigint,
 invoice_count bigint,invoiced_amount_paise bigint,paid_amount_paise bigint,outstanding_amount_paise bigint,overdue_invoice_count bigint,
 on_time_receipt_count bigint,total_receipt_count bigint,last_purchase_at timestamptz
)
language plpgsql stable security definer set search_path='' as $function$
declare v_buyer uuid;
begin
 if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if not private.has_store_permission(p_store_id,'inventory.adjust') then raise exception 'Supplier management permission required' using errcode='42501'; end if;
 select s.organization_id into v_buyer from public.stores s where s.id=p_store_id and s.status='active';
 if v_buyer is null then raise exception 'Active store not found'; end if;
 return query
 with supplier_set as (
  select o.id,o.name,o.legal_name,o.gstin,o.status from public.organizations o
  where o.organization_type='supplier' and o.status='active'
   and not exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=o.id)
   and (exists(select 1 from public.purchase_orders po where po.supplier_organization_id=o.id and po.buyer_organization_id=v_buyer)
    or exists(select 1 from public.supplier_group_buy_campaigns c where c.supplier_organization_id=o.id and c.status in ('active','completed','closed')))
 ), po_stats as (
  select po.supplier_organization_id,count(*) po_count,coalesce(sum(po.subtotal_paise),0)::bigint value_paise,
   count(*) filter(where po.status in ('pending_supplier_confirmation','confirmed','partially_dispatched')) open_count,
   count(*) filter(where po.status in ('dispatched','partially_received')) dispatched_count,
   count(*) filter(where po.status='received') received_count,max(po.created_at) last_at
  from public.purchase_orders po where po.buyer_organization_id=v_buyer group by po.supplier_organization_id
 ), invoice_stats as (
  select po.supplier_organization_id,count(i.id) invoice_count,coalesce(sum(i.invoice_total_paise),0)::bigint invoiced,
   coalesce(sum(i.paid_amount_paise),0)::bigint paid,
   count(i.id) filter(where i.payment_status not in ('paid','settled') and i.due_date<current_date) overdue
  from public.purchase_supplier_invoices i join public.purchase_orders po on po.id=i.purchase_order_id
  where po.buyer_organization_id=v_buyer group by po.supplier_organization_id
 ), receipt_stats as (
  select po.supplier_organization_id,count(distinct gr.id) filter(where gr.received_at::date<=po.expected_delivery_date) on_time,
   count(distinct gr.id) receipt_count
  from public.purchase_goods_receipts gr join public.purchase_orders po on po.id=gr.purchase_order_id
  where po.buyer_organization_id=v_buyer and po.expected_delivery_date is not null group by po.supplier_organization_id
 )
 select ss.id,ss.name,ss.legal_name,ss.gstin,ss.status,rel.id,rel.contact_name,rel.contact_phone,rel.contact_email,rel.supplier_address,
  coalesce(rel.payment_terms_days,0),rel.internal_notes,coalesce(rel.is_preferred,false),coalesce(rel.is_active,true),
  coalesce(ps.po_count,0),coalesce(ps.value_paise,0),coalesce(ps.open_count,0),coalesce(ps.dispatched_count,0),coalesce(ps.received_count,0),
  coalesce(ins.invoice_count,0),coalesce(ins.invoiced,0),coalesce(ins.paid,0),greatest(coalesce(ins.invoiced,0)-coalesce(ins.paid,0),0),
  coalesce(ins.overdue,0),coalesce(rs.on_time,0),coalesce(rs.receipt_count,0),ps.last_at
 from supplier_set ss
 left join public.retailer_supplier_relationships rel on rel.buyer_organization_id=v_buyer and rel.supplier_organization_id=ss.id
 left join po_stats ps on ps.supplier_organization_id=ss.id
 left join invoice_stats ins on ins.supplier_organization_id=ss.id
 left join receipt_stats rs on rs.supplier_organization_id=ss.id
 where coalesce(rel.is_active,true)=true
 order by coalesce(rel.is_preferred,false) desc,coalesce(ps.last_at,'-infinity'::timestamptz) desc,ss.name;
end;$function$;

-- Bind sample requests to the selected retailer store, avoiding ambiguous multi-organisation membership.
create or replace function public.retailer_request_manufacturer_sample(
 p_store_id uuid,p_manufacturer_organization_id uuid,p_product_id uuid,p_sku_id uuid,p_quantity numeric default 1,p_note text default null
) returns uuid language plpgsql security definer set search_path='' as $function$
declare v_actor uuid:=auth.uid(); v_retailer uuid; v_id uuid;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 if not private.has_store_permission(p_store_id,'inventory.adjust') then raise exception 'Retailer supplier management permission required' using errcode='42501'; end if;
 select s.organization_id into v_retailer from public.stores s where s.id=p_store_id and s.status='active';
 if v_retailer is null or not exists(select 1 from public.organizations o where o.id=v_retailer and o.organization_type='retailer' and o.status='active') then
  raise exception 'Active retailer store not found' using errcode='42501';
 end if;
 if coalesce(p_quantity,0)<=0 or p_quantity>100 then raise exception 'Sample quantity must be between 0 and 100' using errcode='22023'; end if;
 if not exists(select 1 from public.manufacturer_product_listings mpl join private.manufacturer_profiles mp on mp.organization_id=mpl.manufacturer_organization_id
  where mpl.manufacturer_organization_id=p_manufacturer_organization_id and mpl.product_id=p_product_id and mpl.sku_id=p_sku_id
  and mpl.availability_status='active' and mp.sampling_available and mp.onboarding_status='approved') then
  raise exception 'This manufacturer product is not available for sampling' using errcode='22023';
 end if;
 insert into private.manufacturer_sample_requests(manufacturer_organization_id,retailer_organization_id,product_id,sku_id,quantity,retailer_note,requested_by)
 values(p_manufacturer_organization_id,v_retailer,p_product_id,p_sku_id,p_quantity,nullif(btrim(coalesce(p_note,'')),''),v_actor)
 returning id into v_id;
 return v_id;
end;$function$;
revoke all on function public.retailer_request_manufacturer_sample(uuid,uuid,uuid,uuid,numeric,text) from public,anon;
grant execute on function public.retailer_request_manufacturer_sample(uuid,uuid,uuid,uuid,numeric,text) to authenticated;

-- Let a retailer add a verified manufacturer SKU to its purchasing assortment.
create or replace function public.retailer_add_manufacturer_product_to_assortment(
 p_store_id uuid,p_manufacturer_organization_id uuid,p_product_id uuid,p_sku_id uuid
) returns boolean language plpgsql security definer set search_path='' as $function$
declare v_actor uuid:=auth.uid(); v_buyer uuid;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 if not private.has_store_permission(p_store_id,'inventory.adjust') then raise exception 'Retailer inventory permission required' using errcode='42501'; end if;
 select s.organization_id into v_buyer from public.stores s join public.organizations o on o.id=s.organization_id
 where s.id=p_store_id and s.status='active' and o.organization_type='retailer' and o.status='active';
 if v_buyer is null then raise exception 'Active retailer store not found' using errcode='42501'; end if;
 if not exists(select 1 from public.manufacturer_product_listings mpl
  join private.manufacturer_profiles mp on mp.organization_id=mpl.manufacturer_organization_id
  join public.products p on p.id=mpl.product_id
  join public.product_skus sku on sku.id=mpl.sku_id
  where mpl.manufacturer_organization_id=p_manufacturer_organization_id and mpl.product_id=p_product_id and mpl.sku_id=p_sku_id
   and mpl.availability_status='active' and mp.onboarding_status='approved' and p.status='active' and p.owner_store_id is null and sku.status='active') then
  raise exception 'This manufacturer SKU is not available for retailer assortment' using errcode='22023';
 end if;
 insert into public.retailer_assortments(retailer_organization_id,sku_id,status)
 values(v_buyer,p_sku_id,'active')
 on conflict(retailer_organization_id,sku_id) do update set status='active',updated_at=now();
 return true;
end;$function$;
revoke all on function public.retailer_add_manufacturer_product_to_assortment(uuid,uuid,uuid,uuid) from public,anon;
grant execute on function public.retailer_add_manufacturer_product_to_assortment(uuid,uuid,uuid,uuid) to authenticated;

-- Return manufacturer wholesale pricing only to the authenticated retailer buying workspace.
create or replace function public.get_lokli_retailer_manufacturer_assortment_pricing(p_store_id uuid)
returns table(sku_id uuid,manufacturer_organization_id uuid,manufacturer_name text,wholesale_price_paise bigint,minimum_order_quantity numeric)
language plpgsql stable security definer set search_path='' as $function$
declare v_buyer uuid;
begin
 if auth.uid() is null then raise exception 'Authentication required' using errcode='28000'; end if;
 if not private.has_store_permission(p_store_id,'inventory.adjust') then raise exception 'Retailer purchasing permission required' using errcode='42501'; end if;
 select s.organization_id into v_buyer from public.stores s where s.id=p_store_id and s.status='active';
 if v_buyer is null then raise exception 'Active retailer store not found' using errcode='42501'; end if;
 return query
 select mpl.sku_id,mp.organization_id,o.name,mpl.wholesale_price_paise,mpl.minimum_order_quantity
 from public.retailer_assortments ra
 join public.manufacturer_product_listings mpl on mpl.sku_id=ra.sku_id and mpl.availability_status='active'
 join private.manufacturer_profiles mp on mp.organization_id=mpl.manufacturer_organization_id and mp.onboarding_status='approved'
 join public.organizations o on o.id=mp.organization_id
 where ra.retailer_organization_id=v_buyer and ra.status='active';
end;$function$;
revoke all on function public.get_lokli_retailer_manufacturer_assortment_pricing(uuid) from public,anon;
grant execute on function public.get_lokli_retailer_manufacturer_assortment_pricing(uuid) to authenticated;

-- Apply manufacturer trade terms to the retailer relationship when a SKU is added to its buying list.
alter table private.manufacturer_profiles drop constraint if exists manufacturer_profiles_credit_days_check;
alter table private.manufacturer_profiles add constraint manufacturer_profiles_credit_days_check check (credit_days between 0 and 90);

create or replace function public.retailer_add_manufacturer_product_to_assortment(
 p_store_id uuid,p_manufacturer_organization_id uuid,p_product_id uuid,p_sku_id uuid
) returns boolean language plpgsql security definer set search_path='' as $function$
declare v_actor uuid:=auth.uid(); v_buyer uuid; v_profile private.manufacturer_profiles%rowtype;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 if not private.has_store_permission(p_store_id,'inventory.adjust') then raise exception 'Retailer inventory permission required' using errcode='42501'; end if;
 select s.organization_id into v_buyer from public.stores s join public.organizations o on o.id=s.organization_id
 where s.id=p_store_id and s.status='active' and o.organization_type='retailer' and o.status='active';
 if v_buyer is null then raise exception 'Active retailer store not found' using errcode='42501'; end if;
 select mp.* into v_profile from private.manufacturer_profiles mp where mp.organization_id=p_manufacturer_organization_id and mp.onboarding_status='approved' for share;
 if not found then raise exception 'Approved manufacturer profile not found' using errcode='22023'; end if;
 if not exists(select 1 from public.manufacturer_product_listings mpl
  join public.products p on p.id=mpl.product_id join public.product_skus sku on sku.id=mpl.sku_id
  where mpl.manufacturer_organization_id=p_manufacturer_organization_id and mpl.product_id=p_product_id and mpl.sku_id=p_sku_id
   and mpl.availability_status='active' and p.status='active' and p.owner_store_id is null and sku.status='active') then
  raise exception 'This manufacturer SKU is not available for retailer assortment' using errcode='22023';
 end if;
 insert into public.retailer_assortments(retailer_organization_id,sku_id,status)
 values(v_buyer,p_sku_id,'active')
 on conflict(retailer_organization_id,sku_id) do update set status='active',updated_at=now();

 insert into public.retailer_supplier_relationships(
  buyer_organization_id,supplier_organization_id,contact_name,contact_phone,contact_email,supplier_address,
  payment_terms_days,internal_notes,is_preferred,is_active,created_by,updated_by
 ) values (
  v_buyer,p_manufacturer_organization_id,v_profile.contact_name,v_profile.contact_phone,v_profile.contact_email,
  concat_ws(', ',nullif(v_profile.address_line,''),nullif(v_profile.city,''),nullif(v_profile.state,''),nullif(v_profile.postal_code,'')),
  case when v_profile.payment_mode='credit' then v_profile.credit_days else 0 end,
  'Lokli manufacturer network · Delivery: '||v_profile.delivery_frequency||' · ETD: '||coalesce(v_profile.etd_window,'to be confirmed'),
  false,true,v_actor,v_actor
 )
 on conflict(buyer_organization_id,supplier_organization_id) do update
 set contact_name=excluded.contact_name,contact_phone=excluded.contact_phone,contact_email=excluded.contact_email,
  supplier_address=excluded.supplier_address,payment_terms_days=excluded.payment_terms_days,
  is_active=true,updated_by=v_actor,updated_at=now();

 if not exists(select 1 from public.supplier_retailer_trade_terms t
  where t.supplier_organization_id=p_manufacturer_organization_id and t.retailer_organization_id=v_buyer
   and t.status in ('pending','accepted') and (t.valid_until is null or t.valid_until>=current_date)) then
  insert into public.supplier_retailer_trade_terms(
   supplier_organization_id,retailer_organization_id,status,payment_mode,credit_days,credit_limit_paise,
   delivery_lead_days,freight_terms,returns_policy,notes,proposed_by,valid_from
  ) values(
   p_manufacturer_organization_id,v_buyer,'pending',
   case when v_profile.payment_mode='credit' then 'credit' else 'advance' end,
   case when v_profile.payment_mode='credit' then v_profile.credit_days else 0 end,
   case when v_profile.payment_mode='credit' then v_profile.credit_limit_paise else 0 end,
   case v_profile.delivery_frequency when 'daily' then 1 when 'weekly' then 7 else 30 end,
   'mutually_agreed','as_per_written_agreement',
   'Manufacturer terms · Delivery cadence: '||v_profile.delivery_frequency||' · Days: '||array_to_string(v_profile.delivery_days,', ')||' · ETD: '||coalesce(v_profile.etd_window,'to be confirmed'),
   v_profile.created_by,current_date
  );
 end if;
 return true;
end;$function$;
revoke all on function public.retailer_add_manufacturer_product_to_assortment(uuid,uuid,uuid,uuid) from public,anon;
grant execute on function public.retailer_add_manufacturer_product_to_assortment(uuid,uuid,uuid,uuid) to authenticated;

-- Show a promoted manufacturer brand on customer home immediately after Admin onboarding, even before its first product.
create or replace function public.get_lokli_promoted_emerging_brands()
returns jsonb language sql stable security definer set search_path='' as $function$
 select coalesce(jsonb_agg(jsonb_build_object(
  'manufacturer_organization_id',mp.organization_id,'brand_name',mp.brand_name,'city',mp.city,
  'quality_certified',mp.quality_certified,'quality_certificate_name',mp.quality_certificate_name,
  'product_id',p.id,'title',p.title,'description',p.description,'image_path',p.image_path,'category_name',pc.name
 ) order by mp.created_at desc,p.title),'[]'::jsonb)
 from private.manufacturer_profiles mp
 left join public.manufacturer_product_listings mpl on mpl.manufacturer_organization_id=mp.organization_id and mpl.availability_status='active'
 left join public.products p on p.id=mpl.product_id and p.status='active' and p.owner_store_id is null
 left join public.product_categories pc on pc.id=p.category_id
 where mp.onboarding_status='approved' and mp.is_emerging_brand and mp.is_lokli_promoted;
$function$;
revoke all on function public.get_lokli_promoted_emerging_brands() from public,authenticated;
grant execute on function public.get_lokli_promoted_emerging_brands() to anon,authenticated;
