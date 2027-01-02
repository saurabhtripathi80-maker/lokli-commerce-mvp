-- Active category taxonomy is public reference data. Allow authenticated retailers
-- (and catalogue browsers) to load the category list while keeping inactive rows hidden.
drop policy if exists product_categories_active_read on public.product_categories;
create policy product_categories_active_read on public.product_categories
  for select to anon, authenticated
  using (is_active = true);

-- Persist retailer-owned product category selection from the Inventory quick-add form.
-- Keep the existing 9-argument RPC for older clients; add a category-aware overload.
create or replace function public.create_retailer_store_product(
  p_store_id uuid,
  p_title text,
  p_brand_name text,
  p_pack_size_label text,
  p_quantity_unit text,
  p_barcode text,
  p_mrp_paise bigint,
  p_gst_rate numeric,
  p_hsn_code text,
  p_category_id uuid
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
  if v_user_id is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  if p_store_id is null or not exists (
    select 1 from public.stores s join public.organizations o on o.id=s.organization_id
    where s.id=p_store_id and o.organization_type='retailer' and o.status='active' and s.status='active'
  ) then raise exception 'Active retailer store not found' using errcode='42501'; end if;
  if not (
    private.has_store_role(p_store_id,array['owner','admin','manager','stock_manager']::text[])
    or exists(select 1 from public.stores s where s.id=p_store_id and private.has_org_role(s.organization_id,array['owner','admin']::text[]))
  ) then raise exception 'You do not have permission to add products to this store' using errcode='42501'; end if;
  if p_title is null or length(btrim(p_title)) not between 2 and 255 then raise exception 'Product name must be between 2 and 255 characters'; end if;
  if p_category_id is null or not exists(select 1 from public.product_categories c where c.id=p_category_id and c.is_active=true) then
    raise exception 'Choose an active product category' using errcode='22023';
  end if;
  if p_quantity_unit not in ('piece','kg','g','litre','ml','pack','dozen') then raise exception 'Choose a supported unit'; end if;
  if p_mrp_paise is null or p_mrp_paise<0 or p_mrp_paise>100000000 then raise exception 'Enter a valid MRP'; end if;
  if p_gst_rate is null or p_gst_rate<0 or p_gst_rate>100 then raise exception 'Enter a valid GST rate'; end if;
  if p_hsn_code is not null and btrim(p_hsn_code) !~ '^[0-9]{4,8}$' then raise exception 'HSN must contain 4 to 8 digits'; end if;
  if p_barcode is not null and length(btrim(p_barcode))>80 then raise exception 'Barcode must be 80 characters or fewer'; end if;
  if p_pack_size_label is not null and length(btrim(p_pack_size_label))>80 then raise exception 'Pack size must be 80 characters or fewer'; end if;

  v_product_id:=gen_random_uuid(); v_sku_id:=gen_random_uuid();
  v_sku_code:='STORE-'||upper(substr(replace(v_sku_id::text,'-',''),1,20));
  insert into public.products(id,category_id,title,brand_name,description,image_path,status,owner_store_id)
  values(v_product_id,p_category_id,btrim(p_title),nullif(btrim(coalesce(p_brand_name,'')),''),null,null,'active',p_store_id);
  insert into public.product_skus(id,product_id,sku_code,barcode,pack_size_label,quantity_unit,mrp_paise,gst_rate,hsn_code,status)
  values(v_sku_id,v_product_id,v_sku_code,nullif(btrim(coalesce(p_barcode,'')),''),nullif(btrim(coalesce(p_pack_size_label,'')),''),p_quantity_unit,p_mrp_paise,p_gst_rate,nullif(btrim(coalesce(p_hsn_code,'')),''),'active');
  insert into public.store_inventory(store_id,sku_id) values(p_store_id,v_sku_id) on conflict(store_id,sku_id) do nothing;
  insert into public.store_product_offers(store_id,sku_id,selling_price_paise,status,available_for_sale)
  values(p_store_id,v_sku_id,p_mrp_paise,'draft',false) on conflict(store_id,sku_id) do nothing;
  return jsonb_build_object('product_id',v_product_id,'sku_id',v_sku_id,'sku_code',v_sku_code,'store_id',p_store_id,'category_id',p_category_id);
end;
$function$;
revoke all on function public.create_retailer_store_product(uuid,text,text,text,text,text,bigint,numeric,text,uuid) from public,anon;
grant execute on function public.create_retailer_store_product(uuid,text,text,text,text,text,bigint,numeric,text,uuid) to authenticated;
