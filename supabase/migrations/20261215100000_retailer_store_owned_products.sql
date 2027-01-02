-- Retailer-owned products: private to the creating store, no master-catalogue approval or image required.
alter table public.products
  add column if not exists owner_store_id uuid references public.stores(id) on delete restrict;

create index if not exists products_owner_store_id_idx
  on public.products(owner_store_id) where owner_store_id is not null;

create or replace function private.is_store_product_published(p_product_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.product_skus ps
    join public.store_product_offers o on o.sku_id = ps.id
    where ps.product_id = p_product_id
      and o.store_id = (select p.owner_store_id from public.products p where p.id = p_product_id)
      and o.status = 'published'
      and o.available_for_sale = true
  );
$function$;
revoke all on function private.is_store_product_published(uuid) from public;
grant execute on function private.is_store_product_published(uuid) to anon, authenticated;

create or replace function private.enforce_store_owned_sku_scope()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_owner_store_id uuid;
  v_sku_id uuid := (to_jsonb(new)->>'sku_id')::uuid;
  v_store_id uuid := (to_jsonb(new)->>'store_id')::uuid;
begin
  select p.owner_store_id into v_owner_store_id
  from public.product_skus ps
  join public.products p on p.id = ps.product_id
  where ps.id = v_sku_id;

  if not found then
    raise exception 'SKU not found' using errcode = '23503';
  end if;
  if v_owner_store_id is not null and v_owner_store_id <> v_store_id then
    raise exception 'This retailer-created product belongs to another store' using errcode = '42501';
  end if;
  return new;
end;
$function$;
revoke all on function private.enforce_store_owned_sku_scope() from public, anon, authenticated;

drop trigger if exists store_inventory_owned_sku_scope on public.store_inventory;
create trigger store_inventory_owned_sku_scope
  before insert or update of store_id, sku_id on public.store_inventory
  for each row execute function private.enforce_store_owned_sku_scope();

drop trigger if exists store_product_offers_owned_sku_scope on public.store_product_offers;
create trigger store_product_offers_owned_sku_scope
  before insert or update of store_id, sku_id on public.store_product_offers
  for each row execute function private.enforce_store_owned_sku_scope();

drop trigger if exists inventory_batches_owned_sku_scope on public.inventory_batches;
create trigger inventory_batches_owned_sku_scope
  before insert or update of store_id, sku_id on public.inventory_batches
  for each row execute function private.enforce_store_owned_sku_scope();

drop trigger if exists inventory_movements_owned_sku_scope on public.inventory_movements;
create trigger inventory_movements_owned_sku_scope
  before insert or update of store_id, sku_id on public.inventory_movements
  for each row execute function private.enforce_store_owned_sku_scope();

drop policy if exists products_public_active_select on public.products;
create policy products_public_active_select on public.products
  for select to anon, authenticated
  using (status = 'active' and (owner_store_id is null or private.is_store_product_published(id)));

drop policy if exists products_store_custom_select on public.products;
create policy products_store_custom_select on public.products
  for select to authenticated
  using (
    status = 'active'
    and owner_store_id is not null
    and (
      private.has_store_role(owner_store_id, array['owner','admin','manager','stock_manager','cashier','viewer']::text[])
      or exists (select 1 from public.stores s where s.id = owner_store_id and private.has_org_role(s.organization_id, array['owner','admin']::text[]))
    )
  );

drop policy if exists product_skus_public_active_select on public.product_skus;
create policy product_skus_public_active_select on public.product_skus
  for select to anon, authenticated
  using (
    status = 'active'
    and exists (
      select 1 from public.products p
      where p.id = product_skus.product_id
        and p.status = 'active'
        and (p.owner_store_id is null or private.is_store_product_published(p.id))
    )
  );

drop policy if exists product_skus_store_custom_select on public.product_skus;
create policy product_skus_store_custom_select on public.product_skus
  for select to authenticated
  using (
    status = 'active'
    and exists (
      select 1 from public.products p
      where p.id = product_skus.product_id
        and p.status = 'active'
        and p.owner_store_id is not null
        and (
          private.has_store_role(p.owner_store_id, array['owner','admin','manager','stock_manager','cashier','viewer']::text[])
          or exists (select 1 from public.stores s where s.id = p.owner_store_id and private.has_org_role(s.organization_id, array['owner','admin']::text[]))
        )
    )
  );

drop policy if exists store_product_offers_public_marketplace_select on public.store_product_offers;
create policy store_product_offers_public_marketplace_select on public.store_product_offers
  for select to anon
  using (
    status = 'published'
    and available_for_sale = true
    and exists (
      select 1
      from public.stores s
      join public.organizations o on o.id = s.organization_id
      join public.product_skus ps on ps.id = store_product_offers.sku_id
      join public.products p on p.id = ps.product_id
      where s.id = store_product_offers.store_id
        and s.status = 'active'
        and o.status = 'active'
        and o.organization_type = 'retailer'
        and (p.owner_store_id is null or p.owner_store_id = s.id)
    )
  );

create or replace function public.search_lokli_master_catalogue(p_query text default null, p_limit integer default 100, p_offset integer default 0)
returns table(
  product_id uuid, title text, brand_name text, description text, image_path text,
  category_id uuid, sku_id uuid, sku_code text, barcode text, pack_size_label text,
  quantity_unit text, pack_quantity numeric, mrp_paise bigint, gst_rate numeric, hsn_code text
)
language sql
stable
set search_path = ''
as $function$
  select p.id, p.title, p.brand_name, p.description, p.image_path, p.category_id,
         ps.id, ps.sku_code, ps.barcode, ps.pack_size_label, ps.quantity_unit,
         ps.pack_quantity, ps.mrp_paise, ps.gst_rate, ps.hsn_code
  from public.products p
  join public.product_skus ps on ps.product_id = p.id
  where p.status = 'active'
    and ps.status = 'active'
    and p.owner_store_id is null
    and (
      nullif(btrim(coalesce(p_query, '')), '') is null
      or position(lower(btrim(p_query)) in lower(concat_ws(' ', p.title, p.brand_name, ps.sku_code, ps.barcode, ps.pack_size_label, ps.hsn_code))) > 0
    )
  order by
    case when nullif(btrim(coalesce(p_query, '')), '') is not null and lower(coalesce(ps.barcode, '')) = lower(btrim(p_query)) then 0 else 1 end,
    p.title, ps.pack_size_label
  limit greatest(1, least(coalesce(p_limit, 100), 200))
  offset greatest(0, coalesce(p_offset, 0));
$function$;

create or replace function public.create_retailer_store_product(
  p_store_id uuid,
  p_title text,
  p_brand_name text default null,
  p_pack_size_label text default null,
  p_quantity_unit text default 'piece',
  p_barcode text default null,
  p_mrp_paise bigint default 0,
  p_gst_rate numeric default 0,
  p_hsn_code text default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_product_id uuid;
  v_sku_id uuid;
  v_sku_code text;
  v_user_id uuid := (select auth.uid());
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_store_id is null
     or not exists (
       select 1 from public.stores s
       join public.organizations o on o.id = s.organization_id
       where s.id = p_store_id
         and o.organization_type = 'retailer'
         and o.status = 'active'
         and s.status = 'active'
     ) then
    raise exception 'Active retailer store not found' using errcode = '42501';
  end if;
  if not (
    private.has_store_role(p_store_id, array['owner','admin','manager','stock_manager']::text[])
    or exists (
      select 1 from public.stores s
      where s.id = p_store_id
        and private.has_org_role(s.organization_id, array['owner','admin']::text[])
    )
  ) then
    raise exception 'You do not have permission to add products to this store' using errcode = '42501';
  end if;
  if p_title is null or length(btrim(p_title)) not between 2 and 255 then
    raise exception 'Product name must be between 2 and 255 characters';
  end if;
  if p_quantity_unit not in ('piece','kg','g','litre','ml','pack','dozen') then
    raise exception 'Choose a supported unit';
  end if;
  if p_mrp_paise is null or p_mrp_paise < 0 or p_mrp_paise > 100000000 then
    raise exception 'Enter a valid MRP';
  end if;
  if p_gst_rate is null or p_gst_rate < 0 or p_gst_rate > 100 then
    raise exception 'Enter a valid GST rate';
  end if;
  if p_hsn_code is not null and btrim(p_hsn_code) !~ '^[0-9]{4,8}$' then
    raise exception 'HSN must contain 4 to 8 digits';
  end if;
  if p_barcode is not null and length(btrim(p_barcode)) > 80 then
    raise exception 'Barcode must be 80 characters or fewer';
  end if;
  if p_pack_size_label is not null and length(btrim(p_pack_size_label)) > 80 then
    raise exception 'Pack size must be 80 characters or fewer';
  end if;

  v_product_id := gen_random_uuid();
  v_sku_id := gen_random_uuid();
  v_sku_code := 'STORE-' || upper(substr(replace(v_sku_id::text, '-', ''), 1, 20));

  insert into public.products(id, title, brand_name, description, image_path, status, owner_store_id)
  values (v_product_id, btrim(p_title), nullif(btrim(coalesce(p_brand_name,'')),''), null, null, 'active', p_store_id);

  insert into public.product_skus(
    id, product_id, sku_code, barcode, pack_size_label, quantity_unit,
    mrp_paise, gst_rate, hsn_code, status
  ) values (
    v_sku_id, v_product_id, v_sku_code, nullif(btrim(coalesce(p_barcode,'')),''),
    nullif(btrim(coalesce(p_pack_size_label,'')),''), p_quantity_unit,
    p_mrp_paise, p_gst_rate, nullif(btrim(coalesce(p_hsn_code,'')),''), 'active'
  );

  insert into public.store_inventory(store_id, sku_id)
  values (p_store_id, v_sku_id)
  on conflict (store_id, sku_id) do nothing;

  insert into public.store_product_offers(store_id, sku_id, selling_price_paise, status, available_for_sale)
  values (p_store_id, v_sku_id, p_mrp_paise, 'draft', false)
  on conflict (store_id, sku_id) do nothing;

  return jsonb_build_object(
    'product_id', v_product_id,
    'sku_id', v_sku_id,
    'sku_code', v_sku_code,
    'store_id', p_store_id
  );
end;
$function$;

revoke all on function public.create_retailer_store_product(uuid,text,text,text,text,text,bigint,numeric,text) from public, anon;
grant execute on function public.create_retailer_store_product(uuid,text,text,text,text,text,bigint,numeric,text) to authenticated;
