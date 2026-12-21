-- During the test phase, retailer owners/admins can use inventory even
-- while onboarding is pending/draft. Only suspended org/store and cross-store
-- SKU access are blocked; there is no activation gate on inventory operations.

CREATE OR REPLACE FUNCTION private.has_store_permission(p_store_id uuid, p_permission text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$;
revoke all on function private.has_store_permission(uuid,text) from public, anon;
grant execute on function private.has_store_permission(uuid,text) to authenticated;

CREATE OR REPLACE FUNCTION private.enforce_store_owned_sku_scope()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
