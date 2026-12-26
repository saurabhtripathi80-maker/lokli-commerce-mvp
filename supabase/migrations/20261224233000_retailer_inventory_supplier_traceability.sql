-- Link stock receipts and movements to the retailer's canonical supplier identity.
-- Keep supplier selectors tenant-scoped: only suppliers connected to this retailer are selectable.
create or replace function public.list_lokli_supplier_directory(p_store_id uuid)
returns table(id uuid,name text,legal_name text,gstin text)
language plpgsql stable security definer set search_path = ''
as $function$
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if not private.has_store_permission(p_store_id,'inventory.adjust') then
    raise exception 'Inventory adjustment permission required' using errcode='42501';
  end if;
  return query
    select distinct o.id,o.name,o.legal_name,o.gstin
    from public.stores s
    join public.retailer_supplier_relationships r
      on r.buyer_organization_id=s.organization_id and r.is_active
    join public.organizations o on o.id=r.supplier_organization_id
    where s.id=p_store_id and s.status='active'
      and o.organization_type='supplier' and o.status='active'
      and not exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=o.id)
    order by o.name
    limit 250;
end;
$function$;

alter table public.inventory_batches
  add column if not exists supplier_organization_id uuid references public.organizations(id);
alter table public.inventory_movements
  add column if not exists supplier_organization_id uuid references public.organizations(id);

create or replace function public.set_lokli_inventory_batch_supplier(
  p_store_id uuid,
  p_batch_id uuid,
  p_supplier_organization_id uuid
) returns jsonb
language plpgsql security definer set search_path = ''
as $function$
declare
  v_buyer uuid;
  v_batch public.inventory_batches%rowtype;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if not private.has_store_permission(p_store_id,'inventory.adjust') then
    raise exception 'Inventory adjustment permission required' using errcode='42501';
  end if;
  select organization_id into v_buyer from public.stores where id=p_store_id and status='active';
  if v_buyer is null then raise exception 'Active retailer store not found'; end if;
  if p_supplier_organization_id is not null and not exists (
    select 1 from public.organizations o
    join public.retailer_supplier_relationships r
      on r.supplier_organization_id=o.id and r.buyer_organization_id=v_buyer and r.is_active
    where o.id=p_supplier_organization_id and o.organization_type='supplier' and o.status='active'
      and not exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=o.id)
  ) then raise exception 'Select an active supplier linked to this retailer' using errcode='22023'; end if;
  select * into v_batch from public.inventory_batches
   where id=p_batch_id and store_id=p_store_id for update;
  if not found then raise exception 'Stock batch not found for this store'; end if;
  update public.inventory_batches set supplier_organization_id=p_supplier_organization_id where id=p_batch_id;
  update public.inventory_movements
     set supplier_organization_id=p_supplier_organization_id
   where id=v_batch.source_movement_id and store_id=p_store_id;
  return jsonb_build_object('batch_id',p_batch_id,'supplier_linked',p_supplier_organization_id is not null);
end;
$function$;
revoke all on function public.set_lokli_inventory_batch_supplier(uuid,uuid,uuid) from public,anon;
grant execute on function public.set_lokli_inventory_batch_supplier(uuid,uuid,uuid) to authenticated;

-- Invoice-to-GRN receipts inherit the selected supplier identity from the reviewed invoice.
create or replace function private.link_invoice_supplier_to_inventory_batch()
returns trigger
language plpgsql security definer set search_path = ''
as $function$
declare
  v_intake_id uuid;
  v_supplier_id uuid;
  v_buyer uuid;
begin
  if new.purchase_invoice_grn_item_id is null then return new; end if;
  select g.intake_id, nullif(i.reviewed_data->>'supplier_organization_id','')::uuid, s.organization_id
    into v_intake_id,v_supplier_id,v_buyer
  from public.purchase_invoice_grn_items gi
  join public.purchase_invoice_grns g on g.id=gi.grn_id
  join public.purchase_invoice_intakes i on i.id=g.intake_id
  join public.stores s on s.id=new.store_id
  where gi.id=new.purchase_invoice_grn_item_id and g.store_id=new.store_id;
  if v_supplier_id is null then return new; end if;
  if not exists (
    select 1 from public.organizations o
    join public.retailer_supplier_relationships r
      on r.supplier_organization_id=o.id and r.buyer_organization_id=v_buyer and r.is_active
    where o.id=v_supplier_id and o.organization_type='supplier' and o.status='active'
      and not exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=o.id)
  ) then raise exception 'Invoice supplier is not an active supplier linked to this retailer'; end if;
  new.supplier_organization_id:=v_supplier_id;
  return new;
end;
$function$;

create or replace function private.sync_inventory_batch_supplier_to_movement()
returns trigger
language plpgsql security definer set search_path = ''
as $function$
begin
  if new.source_movement_id is not null then
    update public.inventory_movements
       set supplier_organization_id=new.supplier_organization_id
     where id=new.source_movement_id and store_id=new.store_id;
  end if;
  return new;
end;
$function$;

drop trigger if exists inventory_batch_invoice_supplier_link on public.inventory_batches;
create trigger inventory_batch_invoice_supplier_link
before insert on public.inventory_batches
for each row execute function private.link_invoice_supplier_to_inventory_batch();

drop trigger if exists inventory_batch_supplier_movement_sync on public.inventory_batches;
create trigger inventory_batch_supplier_movement_sync
after insert or update of source_movement_id,supplier_organization_id on public.inventory_batches
for each row execute function private.sync_inventory_batch_supplier_to_movement();

create index if not exists inventory_batches_store_supplier_idx
  on public.inventory_batches(store_id,supplier_organization_id) where supplier_organization_id is not null;
create index if not exists inventory_movements_store_supplier_idx
  on public.inventory_movements(store_id,supplier_organization_id) where supplier_organization_id is not null;
