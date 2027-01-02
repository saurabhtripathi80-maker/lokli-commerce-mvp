-- Explicitly assign catalogue category and brand references to a product listing.
-- This operation changes classification only; stock, SKU and retailer pricing are untouched.
create or replace function public.admin_assign_product_taxonomy(
  p_product_id uuid,p_category_id uuid,p_brand_id uuid
) returns jsonb
language plpgsql security definer set search_path=''
as $function$
declare
  v_actor uuid:=auth.uid();
  v_before jsonb;
  v_after jsonb;
  v_brand_name text;
begin
  if v_actor is null or not private.has_platform_dispute_permission(v_actor,'platform.catalog.manage') then
    raise exception 'Company Admin catalogue management permission required' using errcode='42501';
  end if;
  if p_product_id is null then raise exception 'Product is required' using errcode='22023'; end if;
  if p_category_id is not null and not exists(select 1 from public.product_categories where id=p_category_id and is_active=true) then
    raise exception 'Selected category is not active or does not exist' using errcode='22023';
  end if;
  if p_brand_id is not null then
    select name into v_brand_name from public.product_brands where id=p_brand_id and is_active=true;
    if v_brand_name is null then raise exception 'Selected brand is not active or does not exist' using errcode='22023'; end if;
  end if;
  select to_jsonb(p) into v_before from public.products p where p.id=p_product_id for update;
  if v_before is null then raise exception 'Product not found' using errcode='P0002'; end if;
  update public.products set category_id=p_category_id,brand_name=v_brand_name,updated_at=now()
    where id=p_product_id returning to_jsonb(products) into v_after;
  insert into private.company_admin_audit_events(actor_user_id,action,reason,before_state,after_state)
  values(v_actor,'company_admin.product.taxonomy_assigned','Admin assigned product category and brand',
    v_before,v_after);
  return jsonb_build_object('product_id',p_product_id,'category_id',p_category_id,'brand_name',v_brand_name);
end;
$function$;
revoke all on function public.admin_assign_product_taxonomy(uuid,uuid,uuid) from public,anon;
grant execute on function public.admin_assign_product_taxonomy(uuid,uuid,uuid) to authenticated;
