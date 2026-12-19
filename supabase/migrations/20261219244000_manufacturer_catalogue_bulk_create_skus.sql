create or replace function public.bulk_import_lokli_company_admin_manufacturer_catalogue(
 p_manufacturer_organization_id uuid,p_source_file_name text,p_rows jsonb
) returns jsonb language plpgsql security definer set search_path=''
as $function$
declare
 v_actor uuid:=auth.uid(); v_brand text; v_item jsonb; v_import_id uuid;
 v_product_id uuid; v_sku_id uuid; v_listing_id uuid; v_total int:=0; v_imported int:=0; v_skipped int:=0; v_row_no int:=0; v_errors jsonb:='[]'::jsonb;
 v_sku_code text; v_price bigint; v_moq numeric;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 if not exists(select 1 from private.company_admin_grants g where g.user_id=v_actor and g.grant_status='active' and (g.staff_role='super_admin' or g.permissions @> array['platform.manage']::text[])) then raise exception 'Company Admin manufacturer management permission required' using errcode='42501'; end if;
 select brand_name into v_brand from private.manufacturer_profiles where organization_id=p_manufacturer_organization_id and onboarding_status='approved';
 if v_brand is null then raise exception 'Approved manufacturer profile not found' using errcode='P0002'; end if;
 if jsonb_typeof(p_rows)<>'array' or jsonb_array_length(p_rows)<1 or jsonb_array_length(p_rows)>1000 then raise exception 'Provide between 1 and 1000 catalogue rows' using errcode='22023'; end if;
 v_total:=jsonb_array_length(p_rows);
 insert into private.manufacturer_catalog_imports(manufacturer_organization_id,source_file_name,total_rows,imported_by)
 values(p_manufacturer_organization_id,coalesce(nullif(p_source_file_name,''),'manufacturer-catalogue.csv'),v_total,v_actor) returning id into v_import_id;
 for v_item in select value from jsonb_array_elements(p_rows) loop
  v_row_no:=v_row_no+1;
  begin
   v_sku_code:=nullif(btrim(v_item->>'sku_code'),'');
   if v_sku_code is null then raise exception 'SKU code is required'; end if;
   v_price:=nullif(v_item->>'wholesale_price_paise','')::bigint;
   if v_price is null or v_price<0 then raise exception 'Wholesale price must be zero or greater'; end if;
   v_moq:=coalesce(nullif(v_item->>'minimum_order_quantity','')::numeric,1);
   if v_moq<=0 then raise exception 'Minimum order quantity must be positive'; end if;
   select ps.id,ps.product_id into v_sku_id,v_product_id from public.product_skus ps where upper(ps.sku_code)=upper(v_sku_code) and ps.status='active' limit 1;
   if v_sku_id is null then
    if exists(select 1 from public.product_skus ps where upper(ps.sku_code)=upper(v_sku_code)) then raise exception 'SKU code already exists but is inactive'; end if;
    if length(coalesce(btrim(v_item->>'product_title'),''))<2 then raise exception 'New SKU requires product_title'; end if;
    if v_item ? 'category_id' and nullif(v_item->>'category_id','') is not null and not exists(select 1 from public.product_categories c where c.id=(v_item->>'category_id')::uuid and c.is_active) then raise exception 'Category is not active'; end if;
    v_product_id:=public.admin_create_lokli_manufacturer_product(
      p_manufacturer_organization_id,
      btrim(v_item->>'product_title'),
      coalesce(nullif(btrim(v_item->>'brand_name'),''),v_brand),
      nullif(v_item->>'category_id','')::uuid,
      nullif(btrim(v_item->>'description'),''),
      v_sku_code,
      nullif(btrim(v_item->>'barcode'),''),
      nullif(btrim(v_item->>'pack_size_label'),''),
      coalesce(nullif(btrim(v_item->>'quantity_unit'),''),'piece'),
      coalesce(nullif(v_item->>'pack_quantity','')::numeric,1),
      coalesce(nullif(v_item->>'mrp_paise','')::bigint,0),
      v_price,
      coalesce(nullif(v_item->>'gst_rate','')::numeric,0),
      nullif(btrim(v_item->>'hsn_code'),''),
      v_moq
    );
    select id into v_sku_id from public.product_skus where upper(sku_code)=upper(v_sku_code) and product_id=v_product_id;
   else
    if v_item ? 'product_title' and nullif(v_item->>'product_title','') is not null and exists(select 1 from public.products p where p.id=v_product_id and lower(p.title)<>lower(btrim(v_item->>'product_title'))) then raise exception 'Product title does not match the existing SKU'; end if;
    select id into v_listing_id from public.manufacturer_product_listings where manufacturer_organization_id=p_manufacturer_organization_id and sku_id=v_sku_id limit 1;
    if v_listing_id is null then
     insert into public.manufacturer_product_listings(manufacturer_organization_id,product_id,sku_id,wholesale_price_paise,minimum_order_quantity,availability_status,is_newly_added,published_at,created_by)
     values(p_manufacturer_organization_id,v_product_id,v_sku_id,v_price,v_moq,'active',true,now(),v_actor);
    else
     update public.manufacturer_product_listings set wholesale_price_paise=v_price,minimum_order_quantity=v_moq,availability_status='active',updated_at=now() where id=v_listing_id;
    end if;
   end if;
   v_imported:=v_imported+1;
  exception when others then
   v_skipped:=v_skipped+1;
   v_errors:=v_errors||jsonb_build_array(jsonb_build_object('row',v_row_no,'sku_code',v_item->>'sku_code','error',sqlerrm));
  end;
  v_product_id:=null;v_sku_id:=null;v_listing_id:=null;
 end loop;
 update private.manufacturer_catalog_imports set imported_rows=v_imported,skipped_rows=v_skipped,error_rows=v_errors where id=v_import_id;
 insert into private.company_admin_audit_events(actor_user_id,target_user_id,action,reason,before_state,after_state)
 values(v_actor,null,'company_admin.manufacturer_catalogue_bulk_import','Manufacturer catalogue CSV imported',null,jsonb_build_object('manufacturer_organization_id',p_manufacturer_organization_id,'import_id',v_import_id,'total_rows',v_total,'imported_rows',v_imported,'skipped_rows',v_skipped));
 return jsonb_build_object('import_id',v_import_id,'total_rows',v_total,'imported_rows',v_imported,'skipped_rows',v_skipped,'errors',v_errors);
end;$function$;
revoke all on function public.bulk_import_lokli_company_admin_manufacturer_catalogue(uuid,text,jsonb) from public,anon;
grant execute on function public.bulk_import_lokli_company_admin_manufacturer_catalogue(uuid,text,jsonb) to authenticated;
