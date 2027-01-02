create or replace function private.has_store_permission(p_store_id uuid, p_permission text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare v_org_id uuid;
begin
  if (select auth.uid()) is null or p_store_id is null or p_permission is null then return false; end if;
  if p_permission not in (
    'orders.read','orders.manage','inventory.read','inventory.history.read','inventory.adjust',
    'pos.sell','offers.manage','customers.read','customers.manage','khata.manage',
    'reports.read','team.manage','store.settings.manage'
  ) then return false; end if;
  select s.organization_id into v_org_id
  from public.stores s join public.organizations o on o.id=s.organization_id
  where s.id=p_store_id and o.organization_type='retailer'
    and o.status<>'suspended' and s.status<>'suspended';
  if v_org_id is null then return false; end if;
  if private.has_org_role(v_org_id,array['owner','admin']::text[]) then return true; end if;
  case p_permission
    when 'orders.read' then return private.has_store_role(p_store_id,array['owner','admin','manager','cashier']::text[]);
    when 'orders.manage' then return private.has_store_role(p_store_id,array['owner','admin','manager']::text[]);
    when 'inventory.read' then return private.has_store_role(p_store_id,array['owner','admin','manager','cashier','stock_manager','viewer']::text[]);
    when 'inventory.history.read' then return private.has_store_role(p_store_id,array['owner','admin','manager','stock_manager']::text[]);
    when 'inventory.adjust' then return private.has_store_role(p_store_id,array['owner','admin','manager','stock_manager']::text[]);
    when 'pos.sell' then return private.has_store_role(p_store_id,array['owner','admin','manager','cashier']::text[]);
    when 'offers.manage' then return private.has_store_role(p_store_id,array['owner','admin','manager','stock_manager']::text[]);
    when 'customers.read' then return private.has_store_role(p_store_id,array['owner','admin','manager','cashier']::text[]);
    when 'customers.manage' then return private.has_store_role(p_store_id,array['owner','admin','manager']::text[]);
    when 'khata.manage' then return private.has_store_role(p_store_id,array['owner','admin','manager']::text[]);
    when 'reports.read' then return private.has_store_role(p_store_id,array['owner','admin','manager']::text[]);
    when 'team.manage' then return private.has_store_role(p_store_id,array['owner','admin','manager']::text[]);
    when 'store.settings.manage' then return private.has_store_role(p_store_id,array['owner','admin','manager']::text[]);
    else return false;
  end case;
end;
$function$;

create or replace function public.save_lokli_store_customer_profile(
  p_store_id uuid, p_customer_id uuid, p_tags text[] default '{}', p_internal_notes text default null
)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_id uuid; v_tags text[];
begin
  if auth.uid() is null or not private.has_store_permission(p_store_id,'customers.manage') then
    raise exception 'You do not have permission to manage store customer notes';
  end if;
  if not exists (select 1 from public.store_orders so where so.store_id=p_store_id and so.customer_id=p_customer_id) then
    raise exception 'Customer has no order history with this store';
  end if;
  if not exists (select 1 from public.profiles p where p.id=p_customer_id and p.role='customer' and p.account_status='active') then
    raise exception 'Active Lokli customer not found';
  end if;
  if p_internal_notes is not null and char_length(p_internal_notes)>2000 then raise exception 'Internal notes must be 2,000 characters or fewer'; end if;
  select coalesce(array_agg(distinct btrim(tag)), '{}'::text[]) into v_tags
  from unnest(coalesce(p_tags,'{}'::text[])) as tag where btrim(tag)<>'';
  if cardinality(v_tags)>10 or exists(select 1 from unnest(v_tags) t where char_length(t)>32) then
    raise exception 'Use up to 10 tags, each 32 characters or fewer';
  end if;
  insert into public.store_customer_relationships(store_id,customer_id,tags,internal_notes,created_by,updated_by)
  values(p_store_id,p_customer_id,v_tags,nullif(btrim(p_internal_notes),''),auth.uid(),auth.uid())
  on conflict(store_id,customer_id) do update
  set tags=excluded.tags,internal_notes=excluded.internal_notes,updated_by=auth.uid(),updated_at=now()
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.save_lokli_store_customer_profile(uuid,uuid,text[],text) from public,anon;
grant execute on function public.save_lokli_store_customer_profile(uuid,uuid,text[],text) to authenticated;