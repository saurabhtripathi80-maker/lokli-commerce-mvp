create or replace function public.get_lokli_customer_cart_v1()
returns table (
  line_id uuid,
  quantity numeric,
  store_id uuid,
  store_name text,
  selling_price_paise bigint,
  sku_code text,
  pack_size_label text,
  quantity_unit text,
  mrp_paise bigint,
  product_title text,
  brand_name text
)
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_customer_id uuid := (select auth.uid());
begin
  if v_customer_id is null then
    raise exception 'Authentication required to view your cart.' using errcode = '42501';
  end if;

  return query
  select
    ci.id,
    ci.quantity,
    ci.store_id,
    s.name,
    spo.selling_price_paise,
    ps.sku_code,
    ps.pack_size_label,
    ps.quantity_unit,
    ps.mrp_paise,
    p.title,
    p.brand_name
  from public.carts c
  join public.cart_items ci on ci.cart_id = c.id
  join public.store_product_offers spo on spo.id = ci.offer_id
  join public.stores s on s.id = ci.store_id
  join public.product_skus ps on ps.id = ci.sku_id
  join public.products p on p.id = ps.product_id
  where c.customer_id = v_customer_id
    and c.status = 'active'
  order by ci.created_at asc;
end;
$function$;

revoke all on function public.get_lokli_customer_cart_v1() from public, anon;
grant execute on function public.get_lokli_customer_cart_v1() to authenticated;
