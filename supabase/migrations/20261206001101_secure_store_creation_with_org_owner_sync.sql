-- This narrow SECURITY DEFINER RPC performs explicit owner/admin authorization,
-- then creates the store and grants existing organization owners/admins access.
create or replace function public.create_lokli_store_for_organization(
 p_organization_id uuid,p_store_name text,p_address_line1 text default null,p_locality text default null,
 p_city text default null,p_state text default null,p_postal_code text default null,p_delivery_radius_km numeric default 5
)
returns table(store_id uuid,store_role text)
language plpgsql security definer set search_path=''
as $$
declare v_user_id uuid:=auth.uid(); v_org_role text; v_store_id uuid; v_store_role text;
begin
 if v_user_id is null then raise exception 'Authentication required' using errcode='28000'; end if;
 if p_store_name is null or length(btrim(p_store_name))<2 or length(btrim(p_store_name))>160 then raise exception 'Store name must be between 2 and 160 characters' using errcode='22023'; end if;
 if p_delivery_radius_km is not null and p_delivery_radius_km<0 then raise exception 'Delivery radius cannot be negative' using errcode='22023'; end if;
 select role into v_org_role from public.organization_memberships where organization_id=p_organization_id and user_id=v_user_id and status='active';
 if v_org_role is null or v_org_role not in ('owner','admin') then raise exception 'Only an active organization owner or admin can add a store' using errcode='42501'; end if;
 v_store_role:=case when v_org_role='owner' then 'owner' else 'admin' end;
 insert into public.stores(organization_id,name,address_line1,locality,city,state,postal_code,country_code,delivery_radius_km,status,created_by)
 values(p_organization_id,btrim(p_store_name),nullif(btrim(p_address_line1),''),nullif(btrim(p_locality),''),nullif(btrim(p_city),''),nullif(btrim(p_state),''),nullif(btrim(p_postal_code),''),'IN',p_delivery_radius_km,'draft',v_user_id)
 returning id into v_store_id;
 insert into public.store_memberships(store_id,organization_id,user_id,role,status,created_by)
 select v_store_id,p_organization_id,om.user_id,case when om.role='owner' then 'owner' else 'admin' end,'active',v_user_id
 from public.organization_memberships om where om.organization_id=p_organization_id and om.status='active' and om.role in ('owner','admin')
 on conflict(store_id,user_id) do update set role=excluded.role,status='active',updated_at=now();
 return query select v_store_id,v_store_role;
end $$;
revoke all on function public.create_lokli_store_for_organization(uuid,text,text,text,text,text,text,numeric) from public,anon;
grant execute on function public.create_lokli_store_for_organization(uuid,text,text,text,text,text,text,numeric) to authenticated;