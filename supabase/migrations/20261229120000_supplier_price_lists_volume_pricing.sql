-- Supplier wholesale price lists with retailer-specific and volume-tier pricing.
create table if not exists public.supplier_price_lists (
 id uuid primary key default gen_random_uuid(),
 supplier_organization_id uuid not null references public.organizations(id) on delete restrict,
 retailer_organization_id uuid references public.organizations(id) on delete restrict,
 list_name text not null check(length(btrim(list_name)) between 3 and 100),
 revision integer not null check(revision>0),
 status text not null default 'published' check(status in ('published','superseded','archived')),
 currency_code text not null default 'INR' check(currency_code='INR'),
 valid_from date not null,
 valid_until date,
 notes text,
 supersedes_id uuid references public.supplier_price_lists(id) on delete set null,
 created_by uuid not null references auth.users(id) on delete restrict,
 created_at timestamptz not null default now(),
 published_at timestamptz not null default now(),
 check(valid_until is null or valid_until>=valid_from),
 check(notes is null or length(notes)<=2000)
);
create unique index if not exists supplier_price_lists_revision_scope_uidx
 on public.supplier_price_lists(supplier_organization_id,coalesce(retailer_organization_id,'00000000-0000-0000-0000-000000000000'::uuid),lower(list_name),revision);
create index if not exists supplier_price_lists_supplier_validity_idx
 on public.supplier_price_lists(supplier_organization_id,status,valid_from desc);
create index if not exists supplier_price_lists_retailer_validity_idx
 on public.supplier_price_lists(retailer_organization_id,status,valid_from desc);

create table if not exists public.supplier_price_list_items (
 id uuid primary key default gen_random_uuid(),
 price_list_id uuid not null references public.supplier_price_lists(id) on delete cascade,
 sku_id uuid not null references public.product_skus(id) on delete restrict,
 product_name_snapshot text not null,
 sku_code_snapshot text not null,
 pack_size_snapshot text,
 minimum_order_quantity numeric(14,3) not null default 1 check(minimum_order_quantity>0),
 unit text not null default 'unit' check(length(btrim(unit)) between 1 and 24),
 gst_rate numeric(5,2) not null default 0 check(gst_rate between 0 and 28),
 freight_terms text,
 notes text,
 created_at timestamptz not null default now(),
 unique(price_list_id,sku_id),
 check(freight_terms is null or length(freight_terms)<=500),
 check(notes is null or length(notes)<=500)
);
create table if not exists public.supplier_price_list_tiers (
 id uuid primary key default gen_random_uuid(),
 price_list_item_id uuid not null references public.supplier_price_list_items(id) on delete cascade,
 minimum_quantity numeric(14,3) not null check(minimum_quantity>0),
 maximum_quantity numeric(14,3),
 unit_price_paise bigint not null check(unit_price_paise>0),
 created_at timestamptz not null default now(),
 check(maximum_quantity is null or maximum_quantity>minimum_quantity),
 unique(price_list_item_id,minimum_quantity)
);
create index if not exists supplier_price_list_tiers_item_qty_idx
 on public.supplier_price_list_tiers(price_list_item_id,minimum_quantity);
create table if not exists public.supplier_price_list_events (
 id uuid primary key default gen_random_uuid(),
 price_list_id uuid not null references public.supplier_price_lists(id) on delete cascade,
 actor_organization_id uuid references public.organizations(id) on delete set null,
 actor_user_id uuid references auth.users(id) on delete set null,
 event_type text not null check(length(btrim(event_type)) between 2 and 80),
 note text,
 created_at timestamptz not null default now(),
 check(note is null or length(note)<=1000)
);

alter table public.supplier_price_lists enable row level security;
alter table public.supplier_price_list_items enable row level security;
alter table public.supplier_price_list_tiers enable row level security;
alter table public.supplier_price_list_events enable row level security;

create or replace function private.can_read_supplier_price_list(p_price_list_id uuid)
returns boolean language sql stable security definer set search_path=''
as $$
 select exists(
  select 1 from public.supplier_price_lists l
  where l.id=p_price_list_id and (
   private.has_org_role(l.supplier_organization_id,array['owner','admin','manager'])
   or (l.retailer_organization_id is not null and private.has_org_role(l.retailer_organization_id,array['owner','admin','manager']))
   or exists(select 1 from public.retailer_supplier_relationships r
      where r.supplier_organization_id=l.supplier_organization_id
       and r.is_active
       and (l.retailer_organization_id is null or r.buyer_organization_id=l.retailer_organization_id)
       and private.has_org_role(r.buyer_organization_id,array['owner','admin','manager']))
  )
 );
$$;
revoke all on function private.can_read_supplier_price_list(uuid) from public,anon;
grant execute on function private.can_read_supplier_price_list(uuid) to authenticated;

drop policy if exists supplier_price_lists_participant_read on public.supplier_price_lists;
create policy supplier_price_lists_participant_read on public.supplier_price_lists for select to authenticated using(private.can_read_supplier_price_list(id));
drop policy if exists supplier_price_list_items_participant_read on public.supplier_price_list_items;
create policy supplier_price_list_items_participant_read on public.supplier_price_list_items for select to authenticated using(private.can_read_supplier_price_list(price_list_id));
drop policy if exists supplier_price_list_tiers_participant_read on public.supplier_price_list_tiers;
create policy supplier_price_list_tiers_participant_read on public.supplier_price_list_tiers for select to authenticated using(exists(select 1 from public.supplier_price_list_items i where i.id=price_list_item_id and private.can_read_supplier_price_list(i.price_list_id)));
drop policy if exists supplier_price_list_events_participant_read on public.supplier_price_list_events;
create policy supplier_price_list_events_participant_read on public.supplier_price_list_events for select to authenticated using(private.can_read_supplier_price_list(price_list_id));

revoke all on public.supplier_price_lists,public.supplier_price_list_items,public.supplier_price_list_tiers,public.supplier_price_list_events from anon,authenticated;
grant select on public.supplier_price_lists,public.supplier_price_list_items,public.supplier_price_list_tiers,public.supplier_price_list_events to authenticated;

create or replace function private.publish_lokli_supplier_price_list(
 p_supplier_organization_id uuid,p_retailer_organization_id uuid,p_list_name text,
 p_valid_from date,p_valid_until date,p_notes text,p_items jsonb
) returns uuid language plpgsql security definer set search_path=''
as $$
declare
 v_user uuid:=auth.uid();v_list uuid:=gen_random_uuid();v_revision integer;v_previous uuid;
 v_item jsonb;v_tier jsonb;v_sku public.product_skus%rowtype;v_product public.products%rowtype;
 v_list_item uuid;v_moq numeric;v_gst numeric;v_min numeric;v_max numeric;v_rate bigint;
 v_previous_max numeric;v_tier_count integer;v_item_count integer:=0;
begin
 if v_user is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if not private.has_org_role(p_supplier_organization_id,array['owner','admin','manager']) then raise exception 'Supplier organisation access denied' using errcode='42501'; end if;
 if not exists(select 1 from public.organizations o where o.id=p_supplier_organization_id and o.organization_type='supplier' and o.status='active') then raise exception 'Active supplier organisation not found'; end if;
 if p_retailer_organization_id is not null then
  if not exists(select 1 from public.organizations o where o.id=p_retailer_organization_id and o.organization_type='retailer' and o.status='active') then raise exception 'Active retailer organisation not found'; end if;
  if not exists(select 1 from public.retailer_supplier_relationships r where r.buyer_organization_id=p_retailer_organization_id and r.supplier_organization_id=p_supplier_organization_id and r.is_active) then raise exception 'Retailer-specific price lists require an active supplier relationship'; end if;
 end if;
 if length(btrim(coalesce(p_list_name,''))) not between 3 and 100 then raise exception 'Price list name must be 3 to 100 characters'; end if;
 if p_valid_from is null or p_valid_from<current_date or (p_valid_until is not null and p_valid_until<p_valid_from) then raise exception 'Enter a valid price list effective period'; end if;
 if coalesce(jsonb_typeof(p_items),'')<>'array' or jsonb_array_length(p_items) not between 1 and 200 then raise exception 'Add between 1 and 200 SKUs to the price list'; end if;
 if exists(select 1 from jsonb_array_elements(p_items) x group by x->>'sku_id' having count(*)>1) then raise exception 'A SKU can appear only once in a price list'; end if;
 select id into v_previous from public.supplier_price_lists
 where supplier_organization_id=p_supplier_organization_id
 and retailer_organization_id is not distinct from p_retailer_organization_id
 and lower(list_name)=lower(btrim(p_list_name))
 order by revision desc limit 1 for update;
 select coalesce(max(revision),0)+1 into v_revision from public.supplier_price_lists
 where supplier_organization_id=p_supplier_organization_id
 and retailer_organization_id is not distinct from p_retailer_organization_id
 and lower(list_name)=lower(btrim(p_list_name));
 update public.supplier_price_lists set status='superseded'
 where supplier_organization_id=p_supplier_organization_id
 and retailer_organization_id is not distinct from p_retailer_organization_id
 and lower(list_name)=lower(btrim(p_list_name)) and status='published';
 insert into public.supplier_price_lists(id,supplier_organization_id,retailer_organization_id,list_name,revision,status,valid_from,valid_until,notes,supersedes_id,created_by)
 values(v_list,p_supplier_organization_id,p_retailer_organization_id,btrim(p_list_name),v_revision,'published',p_valid_from,p_valid_until,left(nullif(btrim(coalesce(p_notes,'')),''),2000),v_previous,v_user);
 for v_item in select value from jsonb_array_elements(p_items) loop
  select * into v_sku from public.product_skus where id=(v_item->>'sku_id')::uuid and status='active';
  if not found then raise exception 'Price list contains an inactive or missing SKU'; end if;
  select * into v_product from public.products where id=v_sku.product_id and status='active';
  if not found then raise exception 'Price list contains a SKU with an inactive product'; end if;
  if not exists(select 1 from public.product_catalog_submissions s where s.supplier_organization_id=p_supplier_organization_id and s.approved_sku_id=v_sku.id and s.status='approved')
    and not exists(select 1 from public.supplier_product_catalogue_mappings m where m.supplier_organization_id=p_supplier_organization_id and m.lokli_product_id=v_sku.product_id and m.status='approved') then
   raise exception 'SKU % is not in this supplier approved catalogue',v_sku.sku_code;
  end if;
  v_moq:=coalesce(nullif(v_item->>'minimum_order_quantity','')::numeric,1);
  v_gst:=coalesce(nullif(v_item->>'gst_rate','')::numeric,v_sku.gst_rate,0);
  if v_moq<=0 or v_gst<0 or v_gst>28 then raise exception 'Enter a valid MOQ and GST rate'; end if;
  insert into public.supplier_price_list_items(price_list_id,sku_id,product_name_snapshot,sku_code_snapshot,pack_size_snapshot,minimum_order_quantity,unit,gst_rate,freight_terms,notes)
  values(v_list,v_sku.id,v_product.title,v_sku.sku_code,v_sku.pack_size_label,v_moq,coalesce(nullif(btrim(v_item->>'unit'),''),'unit'),v_gst,left(nullif(btrim(coalesce(v_item->>'freight_terms','')),''),500),left(nullif(btrim(coalesce(v_item->>'notes','')),''),500))
  returning id into v_list_item;
  if coalesce(jsonb_typeof(v_item->'tiers'),'')<>'array' or jsonb_array_length(v_item->'tiers') not between 1 and 20 then raise exception 'Each SKU needs between 1 and 20 price tiers'; end if;
  v_previous_max:=null;v_tier_count:=0;
  for v_tier in select value from jsonb_array_elements(v_item->'tiers') order by (value->>'minimum_quantity')::numeric loop
   v_min:=(v_tier->>'minimum_quantity')::numeric;
   v_max:=nullif(v_tier->>'maximum_quantity','')::numeric;
   v_rate:=(v_tier->>'unit_price_paise')::bigint;
   if v_min<v_moq or (v_max is not null and v_max<=v_min) or v_rate<=0 then raise exception 'Invalid volume price tier for SKU %',v_sku.sku_code; end if;
   if v_tier_count>0 and (v_previous_max is null or v_min<=v_previous_max) then raise exception 'Price tiers overlap or have an open-ended tier before the final tier'; end if;
   insert into public.supplier_price_list_tiers(price_list_item_id,minimum_quantity,maximum_quantity,unit_price_paise)
   values(v_list_item,v_min,v_max,v_rate);
   v_previous_max:=v_max;v_tier_count:=v_tier_count+1;
  end loop;
  if v_tier_count=0 then raise exception 'Every SKU needs at least one volume price tier'; end if;
  v_item_count:=v_item_count+1;
 end loop;
 insert into public.supplier_price_list_events(price_list_id,actor_organization_id,actor_user_id,event_type,note)
 values(v_list,p_supplier_organization_id,v_user,'price_list_published','Published revision '||v_revision);
 return v_list;
end;
$$;
create or replace function public.publish_lokli_supplier_price_list(
 p_supplier_organization_id uuid,p_retailer_organization_id uuid,p_list_name text,
 p_valid_from date,p_valid_until date,p_notes text,p_items jsonb
) returns uuid language sql set search_path='' as $$
 select private.publish_lokli_supplier_price_list($1,$2,$3,$4,$5,$6,$7);
$$;
revoke all on function private.publish_lokli_supplier_price_list(uuid,uuid,text,date,date,text,jsonb) from public,anon;
grant execute on function private.publish_lokli_supplier_price_list(uuid,uuid,text,date,date,text,jsonb) to authenticated;
revoke all on function public.publish_lokli_supplier_price_list(uuid,uuid,text,date,date,text,jsonb) from public,anon;
grant execute on function public.publish_lokli_supplier_price_list(uuid,uuid,text,date,date,text,jsonb) to authenticated;
