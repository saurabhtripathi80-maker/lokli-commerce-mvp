
alter table public.purchase_orders
  add column if not exists delivery_store_id uuid references public.stores(id) on delete restrict,
  add column if not exists delivery_store_name_snapshot text,
  add column if not exists delivery_address_snapshot text,
  add column if not exists delivery_locality_snapshot text,
  add column if not exists delivery_city_snapshot text,
  add column if not exists delivery_state_snapshot text,
  add column if not exists delivery_postal_code_snapshot text;

create or replace function private.snapshot_lokli_po_ship_to()
returns trigger language plpgsql security definer set search_path=''
as $$
declare v_store public.stores%rowtype; v_count integer;
begin
  if new.delivery_store_id is not null then return new; end if;
  select count(*) into v_count from public.stores s
    where s.organization_id=new.buyer_organization_id and s.status='active';
  if v_count=1 then
    select * into v_store from public.stores s
      where s.organization_id=new.buyer_organization_id and s.status='active' limit 1;
    new.delivery_store_id:=v_store.id;
    new.delivery_store_name_snapshot:=v_store.name;
    new.delivery_address_snapshot:=concat_ws(', ',nullif(v_store.address_line1,''),nullif(v_store.address_line2,''));
    new.delivery_locality_snapshot:=v_store.locality;
    new.delivery_city_snapshot:=v_store.city;
    new.delivery_state_snapshot:=v_store.state;
    new.delivery_postal_code_snapshot:=v_store.postal_code;
  end if;
  return new;
end;
$$;
revoke all on function private.snapshot_lokli_po_ship_to() from public,anon,authenticated;
drop trigger if exists purchase_order_default_ship_to on public.purchase_orders;
create trigger purchase_order_default_ship_to before insert on public.purchase_orders
for each row execute function private.snapshot_lokli_po_ship_to();

create or replace function private.set_lokli_purchase_order_delivery_store(p_purchase_order_id uuid,p_store_id uuid)
returns jsonb language plpgsql volatile security definer set search_path=''
as $$
declare v_po public.purchase_orders%rowtype; v_store public.stores%rowtype;
begin
  if (select auth.uid()) is null then raise exception 'Authentication required' using errcode='42501'; end if;
  select * into v_po from public.purchase_orders where id=p_purchase_order_id for update;
  if not found then raise exception 'Purchase order not found'; end if;
  if v_po.status<>'pending_supplier_confirmation' then raise exception 'Ship-to store can only be changed before supplier confirmation'; end if;
  select * into v_store from public.stores where id=p_store_id and organization_id=v_po.buyer_organization_id and status='active';
  if not found then raise exception 'Choose an active store belonging to this retailer organisation'; end if;
  if not private.has_store_permission(v_store.id,'inventory.adjust') then raise exception 'Store inventory permission required to assign this delivery location' using errcode='42501'; end if;
  update public.purchase_orders set
    delivery_store_id=v_store.id,
    delivery_store_name_snapshot=v_store.name,
    delivery_address_snapshot=concat_ws(', ',nullif(v_store.address_line1,''),nullif(v_store.address_line2,'')),
    delivery_locality_snapshot=v_store.locality,
    delivery_city_snapshot=v_store.city,
    delivery_state_snapshot=v_store.state,
    delivery_postal_code_snapshot=v_store.postal_code,
    updated_at=now()
  where id=v_po.id;
  return jsonb_build_object('purchase_order_id',v_po.id,'delivery_store_id',v_store.id);
end;
$$;
create or replace function public.set_lokli_purchase_order_delivery_store(p_purchase_order_id uuid,p_store_id uuid)
returns jsonb language sql volatile security invoker set search_path=''
as $$ select private.set_lokli_purchase_order_delivery_store(p_purchase_order_id,p_store_id); $$;
revoke all on function private.set_lokli_purchase_order_delivery_store(uuid,uuid) from public,anon,authenticated;
grant execute on function private.set_lokli_purchase_order_delivery_store(uuid,uuid) to authenticated;
revoke all on function public.set_lokli_purchase_order_delivery_store(uuid,uuid) from public,anon;
grant execute on function public.set_lokli_purchase_order_delivery_store(uuid,uuid) to authenticated;

create or replace function private.respond_lokli_purchase_order(p_purchase_order_id uuid,p_action text,p_note text default null)
returns jsonb language plpgsql volatile security definer set search_path=''
as $$
declare v_po public.purchase_orders%rowtype;
begin
  if (select auth.uid()) is null then raise exception 'Authentication required' using errcode='42501'; end if;
  select * into v_po from public.purchase_orders where id=p_purchase_order_id for update;
  if not found then raise exception 'Purchase order not found'; end if;
  if not private.is_lokli_org_member(v_po.supplier_organization_id,'supplier') then raise exception 'Supplier organisation access required' using errcode='42501'; end if;
  if p_action='confirm' and v_po.status='pending_supplier_confirmation' then
    if v_po.delivery_store_id is null then raise exception 'Retailer must select a delivery store before PO confirmation'; end if;
    update public.purchase_orders set status='confirmed',confirmed_at=now(),updated_at=now() where id=v_po.id;
  elsif p_action='reject' and v_po.status='pending_supplier_confirmation' then
    update public.purchase_orders set status='rejected',rejected_at=now(),updated_at=now() where id=v_po.id;
  else raise exception 'This purchase order cannot be changed with the requested action'; end if;
  return jsonb_build_object('purchase_order_id',v_po.id,'action',p_action,'note',left(coalesce(p_note,''),500));
end;
$$;
create or replace function public.respond_lokli_purchase_order(p_purchase_order_id uuid,p_action text,p_note text default null)
returns jsonb language sql volatile security invoker set search_path=''
as $$ select private.respond_lokli_purchase_order(p_purchase_order_id,p_action,p_note); $$;
revoke all on function private.respond_lokli_purchase_order(uuid,text,text) from public,anon,authenticated;
grant execute on function private.respond_lokli_purchase_order(uuid,text,text) to authenticated;
revoke all on function public.respond_lokli_purchase_order(uuid,text,text) from public,anon;
grant execute on function public.respond_lokli_purchase_order(uuid,text,text) to authenticated;

create or replace function private.guard_lokli_grn_ship_to()
returns trigger language plpgsql security definer set search_path=''
as $$
declare v_store_id uuid;
begin
  select delivery_store_id into v_store_id from public.purchase_orders where id=new.purchase_order_id;
  if v_store_id is null or new.store_id is distinct from v_store_id then
    raise exception 'Goods Receipt must be recorded against the PO delivery store';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_lokli_grn_ship_to() from public,anon,authenticated;
drop trigger if exists purchase_grn_matches_po_ship_to on public.purchase_goods_receipts;
create trigger purchase_grn_matches_po_ship_to before insert on public.purchase_goods_receipts
for each row execute function private.guard_lokli_grn_ship_to();
