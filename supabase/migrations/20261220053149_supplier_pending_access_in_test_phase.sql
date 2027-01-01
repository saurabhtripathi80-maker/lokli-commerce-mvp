create or replace function private.is_lokli_org_member(p_org_id uuid,p_org_type text)
returns boolean language sql stable security definer set search_path=''
as $$
 select exists(select 1 from public.organizations o join public.organization_memberships m on m.organization_id=o.id
  where o.id=p_org_id and o.organization_type=p_org_type
   and (o.status='active' or (p_org_type='supplier' and o.status='pending' and public.lokli_supplier_test_mode_enabled()))
   and m.user_id=(select auth.uid()) and m.status='active' and m.role in ('owner','admin','manager'));
$$;

create or replace function private.create_lokli_supplier_group_buy_campaign(
 p_supplier_organization_id uuid,p_title text,p_description text,p_starts_at timestamptz,p_ends_at timestamptz,p_items jsonb
) returns uuid language plpgsql security definer set search_path=''
as $function$
declare v_campaign_id uuid;v_item jsonb;v_sku uuid;v_supplier_name text;
begin
 if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if not private.is_lokli_org_member(p_supplier_organization_id,'supplier') then raise exception 'Supplier organisation membership required' using errcode='42501'; end if;
 if p_title is null or char_length(btrim(p_title)) not between 3 and 160 or p_ends_at<=coalesce(p_starts_at,now()) or coalesce(jsonb_typeof(p_items),'')<>'array' or jsonb_array_length(p_items)=0 then raise exception 'Valid campaign title, dates and at least one SKU are required'; end if;
 select name into v_supplier_name from public.organizations where id=p_supplier_organization_id and organization_type='supplier'
  and (status='active' or (status='pending' and public.lokli_supplier_test_mode_enabled()));
 if v_supplier_name is null then raise exception 'Supplier organisation not available in the current test mode'; end if;
 insert into public.supplier_group_buy_campaigns(supplier_organization_id,supplier_name,title,description,starts_at,ends_at,status,created_by)
 values(p_supplier_organization_id,v_supplier_name,btrim(p_title),nullif(btrim(p_description),''),coalesce(p_starts_at,now()),p_ends_at,
  case when coalesce(p_starts_at,now())>now() then 'scheduled' else 'active' end,auth.uid()) returning id into v_campaign_id;
 for v_item in select value from jsonb_array_elements(p_items) loop
  v_sku:=(v_item->>'sku_id')::uuid;
  if not exists(select 1 from public.product_skus s join public.products p on p.id=s.product_id where s.id=v_sku and s.status='active' and p.status='active') then
   raise exception 'Supplier campaign SKU must be active in Lokli catalogue'; end if;
  insert into public.supplier_group_buy_items(campaign_id,sku_id,unit_price_paise,minimum_order_quantity,max_quantity_per_mart)
  values(v_campaign_id,v_sku,(v_item->>'unit_price_paise')::bigint,coalesce((v_item->>'minimum_order_quantity')::numeric,1),nullif(v_item->>'max_quantity_per_mart','')::numeric);
 end loop;
 return v_campaign_id;
end;
$function$;

create or replace function public.admin_attach_lokli_supplier_login(p_supplier_organization_id uuid,p_supplier_auth_user_id uuid,p_username text)
returns jsonb language plpgsql security definer set search_path=''
as $function$
declare v_actor uuid:=auth.uid();v_org public.organizations%rowtype;
begin
 if v_actor is null or not exists(select 1 from private.company_admin_grants g where g.user_id=v_actor and g.staff_role='super_admin' and g.grant_status='active' and g.revoked_at is null) then
  raise exception 'Company Super Admin permission required' using errcode='42501'; end if;
 if p_supplier_organization_id is null or p_supplier_auth_user_id is null or p_username is null or p_username !~ '^[A-Z0-9]{9}$' then
  raise exception 'Supplier, user and valid Supplier Login ID are required' using errcode='22023'; end if;
 select * into v_org from public.organizations o where o.id=p_supplier_organization_id and o.organization_type='supplier'
  and (o.status='active' or (o.status='pending' and public.lokli_supplier_test_mode_enabled()))
  and not exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=o.id) for update;
 if not found then raise exception 'Supplier organisation not available in the current test mode' using errcode='P0002'; end if;
 if not exists(select 1 from auth.users u where u.id=p_supplier_auth_user_id) then raise exception 'Supplier authentication identity not found' using errcode='P0002'; end if;
 if exists(select 1 from public.supplier_login_accounts a where a.organization_id=p_supplier_organization_id or a.auth_user_id=p_supplier_auth_user_id)
  or exists(select 1 from public.organization_memberships m where m.organization_id=p_supplier_organization_id and m.status='active' and m.role='owner') then
  raise exception 'A supplier login or active owner already exists' using errcode='23505'; end if;
 insert into public.organization_memberships(organization_id,user_id,role,status,invited_by) values(p_supplier_organization_id,p_supplier_auth_user_id,'owner','active',v_actor);
 insert into public.supplier_login_accounts(username,auth_user_id,organization_id,created_by,status) values(p_username,p_supplier_auth_user_id,p_supplier_organization_id,v_actor,'active');
 insert into private.company_admin_audit_events(actor_user_id,target_user_id,action,reason,after_state)
 values(v_actor,p_supplier_auth_user_id,'company_admin.supplier.login_created','Created Admin-issued Supplier workspace login for '||v_org.name,
  jsonb_build_object('organization_id',p_supplier_organization_id,'organization_name',v_org.name,'username',p_username));
 return jsonb_build_object('organization_id',p_supplier_organization_id,'username',p_username,'status','active');
end;
$function$;
revoke all on function public.admin_attach_lokli_supplier_login(uuid,uuid,text) from public,anon;
grant execute on function public.admin_attach_lokli_supplier_login(uuid,uuid,text) to authenticated;
