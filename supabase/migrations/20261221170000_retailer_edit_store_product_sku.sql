-- Allow an authorized retailer store manager to correct a store-owned product/SKU and its store price.
create or replace function public.update_retailer_store_product(
  p_store_id uuid,
  p_sku_id uuid,
  p_title text,
  p_brand_name text,
  p_pack_size_label text,
  p_barcode text,
  p_mrp_paise bigint,
  p_gst_rate numeric,
  p_hsn_code text,
  p_selling_price_paise bigint
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_product_id uuid;
  v_offer_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode='28000';
  end if;
  if p_store_id is null or p_sku_id is null then
    raise exception 'Store and SKU are required' using errcode='22023';
  end if;
  if not private.has_store_permission(p_store_id, 'offers.manage') then
    raise exception 'You do not have permission to edit this store product' using errcode='42501';
  end if;
  if p_title is null or char_length(btrim(p_title)) < 2 or char_length(btrim(p_title)) > 255 then
    raise exception 'Product name must be between 2 and 255 characters' using errcode='22023';
  end if;
  if p_mrp_paise is null or p_mrp_paise < 0 or p_mrp_paise > 100000000 then
    raise exception 'Enter a valid MRP' using errcode='22023';
  end if;
  if p_gst_rate is null or p_gst_rate < 0 or p_gst_rate > 100 then
    raise exception 'Enter a valid GST percentage' using errcode='22023';
  end if;
  if p_selling_price_paise is null or p_selling_price_paise < 0 or p_selling_price_paise > 100000000 then
    raise exception 'Enter a valid selling price; use 0 only while price is not yet set' using errcode='22023';
  end if;

  select ps.product_id, o.id
    into v_product_id, v_offer_id
  from public.product_skus ps
  join public.products p on p.id = ps.product_id
  join public.store_product_offers o on o.sku_id = ps.id and o.store_id = p_store_id
  where ps.id = p_sku_id
    and p.owner_store_id = p_store_id
  for update of ps, p, o;

  if not found then
    raise exception 'Store-owned product or offer not found for this store' using errcode='P0002';
  end if;

  update public.products
  set title = btrim(p_title),
      brand_name = nullif(btrim(coalesce(p_brand_name, '')), ''),
      updated_at = now()
  where id = v_product_id and owner_store_id = p_store_id;

  update public.product_skus
  set pack_size_label = nullif(btrim(coalesce(p_pack_size_label, '')), ''),
      barcode = nullif(btrim(coalesce(p_barcode, '')), ''),
      mrp_paise = p_mrp_paise,
      gst_rate = p_gst_rate,
      hsn_code = nullif(btrim(coalesce(p_hsn_code, '')), ''),
      updated_at = now()
  where id = p_sku_id and product_id = v_product_id;

  update public.store_product_offers
  set selling_price_paise = p_selling_price_paise,
      -- A zero price must never make a product purchasable.
      available_for_sale = case when p_selling_price_paise = 0 then false else available_for_sale end,
      status = case when p_selling_price_paise = 0 and status = 'published' then 'draft' else status end,
      updated_at = now()
  where id = v_offer_id;

  return jsonb_build_object(
    'product_id', v_product_id,
    'sku_id', p_sku_id,
    'offer_id', v_offer_id,
    'selling_price_paise', p_selling_price_paise,
    'price_set', p_selling_price_paise > 0
  );
end;
$function$;

revoke all on function public.update_retailer_store_product(uuid,uuid,text,text,text,text,bigint,numeric,text,bigint) from public, anon;
grant execute on function public.update_retailer_store_product(uuid,uuid,text,text,text,text,bigint,numeric,text,bigint) to authenticated;
