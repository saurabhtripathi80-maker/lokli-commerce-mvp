-- Customer order returns with inspection-controlled saleable restock and quarantine.
create table if not exists public.customer_order_returns (
  id uuid primary key default gen_random_uuid(),
  return_number text not null unique,
  store_order_id uuid not null references public.store_orders(id) on delete restrict,
  store_id uuid not null references public.stores(id) on delete restrict,
  customer_id uuid not null references auth.users(id) on delete restrict,
  status text not null default 'requested' check(status in ('requested','approved','rejected','inspected','closed')),
  reason text not null check(reason in ('wrong_item','damaged_on_delivery','missing_item','quality_issue','other')),
  customer_note text,
  retailer_note text,
  requested_at timestamptz not null default now(),
  inspected_at timestamptz,
  inspected_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.customer_order_return_items (
  id uuid primary key default gen_random_uuid(),
  return_id uuid not null references public.customer_order_returns(id) on delete cascade,
  store_order_item_id uuid not null references public.store_order_items(id) on delete restrict,
  sku_id uuid not null references public.product_skus(id) on delete restrict,
  requested_quantity numeric(14,3) not null check(requested_quantity>0),
  received_quantity numeric(14,3) not null default 0 check(received_quantity>=0 and received_quantity<=requested_quantity),
  inspection_condition text not null default 'pending' check(inspection_condition in ('pending','sealed_good','damaged','expired','broken_seal','wrong_item')),
  disposition text not null default 'pending' check(disposition in ('pending','restock','damaged','expired','quarantine')),
  inspection_note text,
  status text not null default 'requested' check(status in ('requested','inspected')),
  created_at timestamptz not null default now(),
  unique(return_id,store_order_item_id)
);
create table if not exists public.customer_order_return_events (
  id uuid primary key default gen_random_uuid(),
  return_id uuid not null references public.customer_order_returns(id) on delete cascade,
  from_status text,
  to_status text not null,
  actor_user_id uuid not null references auth.users(id),
  note text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create table if not exists public.store_return_quarantine (
  id uuid primary key default gen_random_uuid(),
  return_item_id uuid not null unique references public.customer_order_return_items(id) on delete restrict,
  store_id uuid not null references public.stores(id) on delete restrict,
  sku_id uuid not null references public.product_skus(id) on delete restrict,
  quantity numeric(14,3) not null check(quantity>0),
  condition text not null check(condition in ('damaged','expired','broken_seal','wrong_item')),
  reason text,
  status text not null default 'quarantined' check(status in ('quarantined','disposed','supplier_claim','resolved')),
  inspected_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists customer_order_returns_customer_idx on public.customer_order_returns(customer_id,created_at desc);
create index if not exists customer_order_returns_store_idx on public.customer_order_returns(store_id,status,created_at desc);
create index if not exists customer_order_return_items_return_idx on public.customer_order_return_items(return_id);
create index if not exists store_return_quarantine_store_idx on public.store_return_quarantine(store_id,status,created_at desc);

alter table public.customer_order_returns enable row level security;
alter table public.customer_order_return_items enable row level security;
alter table public.customer_order_return_events enable row level security;
alter table public.store_return_quarantine enable row level security;

drop policy if exists customer_order_returns_participant_read on public.customer_order_returns;
create policy customer_order_returns_participant_read on public.customer_order_returns for select to authenticated
using(customer_id=(select auth.uid()) or private.has_store_permission(store_id,'orders.manage'));
drop policy if exists customer_order_return_items_participant_read on public.customer_order_return_items;
create policy customer_order_return_items_participant_read on public.customer_order_return_items for select to authenticated
using(exists(select 1 from public.customer_order_returns r where r.id=return_id and
 (r.customer_id=(select auth.uid()) or private.has_store_permission(r.store_id,'orders.manage'))));
drop policy if exists customer_order_return_events_participant_read on public.customer_order_return_events;
create policy customer_order_return_events_participant_read on public.customer_order_return_events for select to authenticated
using(exists(select 1 from public.customer_order_returns r where r.id=return_id and
 (r.customer_id=(select auth.uid()) or private.has_store_permission(r.store_id,'orders.manage'))));
drop policy if exists store_return_quarantine_inventory_read on public.store_return_quarantine;
create policy store_return_quarantine_inventory_read on public.store_return_quarantine for select to authenticated
using(private.has_store_permission(store_id,'inventory.manage'));

revoke all on public.customer_order_returns,public.customer_order_return_items,public.customer_order_return_events,public.store_return_quarantine from anon,authenticated;
grant select on public.customer_order_returns,public.customer_order_return_items,public.customer_order_return_events,public.store_return_quarantine to authenticated;

create or replace function private.guard_lokli_uninspected_inventory_return()
returns trigger language plpgsql set search_path=''
as $function$
begin
  if new.movement_type='return' and not exists(
    select 1
    from public.customer_order_return_items ri
    join public.customer_order_returns r on r.id=ri.return_id
    where ri.id=new.reference_id
      and new.reference_type='customer_order_return'
      and ri.sku_id=new.sku_id
      and r.store_id=new.store_id
      and ri.status='inspected'
      and ri.inspection_condition='sealed_good'
      and ri.disposition='restock'
      and ri.received_quantity=new.quantity
  ) then
    raise exception 'Customer return stock must be inspected as sealed and saleable before restocking'
      using errcode='23514';
  end if;
  return new;
end;
$function$;

create or replace function public.create_lokli_customer_return_request(
 p_store_order_id uuid,p_reason text,p_note text,p_items jsonb
) returns uuid language plpgsql security definer set search_path=''
as $function$
declare
 v_user uuid:=(select auth.uid()); v_order public.store_orders%rowtype;
 v_return_id uuid; v_return_number text; v_item jsonb; v_order_item public.store_order_items%rowtype;
 v_qty numeric; v_already numeric;
begin
 if v_user is null then raise exception 'Authentication required' using errcode='42501'; end if;
 select * into v_order from public.store_orders where id=p_store_order_id and customer_id=v_user for update;
 if not found then raise exception 'Order not found for this customer' using errcode='P0002'; end if;
 if v_order.status<>'delivered' or v_order.delivered_at is null or v_order.delivered_at<now()-interval '7 days' then
  raise exception 'Returns can be requested within 7 days after verified delivery' using errcode='23514';
 end if;
 if p_reason not in ('wrong_item','damaged_on_delivery','missing_item','quality_issue','other')
  or p_items is null or jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)=0 or jsonb_array_length(p_items)>30
  or (p_note is not null and length(btrim(p_note))>1000) then
  raise exception 'Enter a valid return reason, note and at least one item' using errcode='22023';
 end if;
 v_return_number:='LKR-'||to_char(clock_timestamp(),'YYMMDD')||'-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,6));
 insert into public.customer_order_returns(return_number,store_order_id,store_id,customer_id,reason,customer_note)
 values(v_return_number,v_order.id,v_order.store_id,v_user,p_reason,nullif(btrim(p_note),'')) returning id into v_return_id;
 for v_item in select value from jsonb_array_elements(p_items) loop
  select * into v_order_item from public.store_order_items
   where id=(v_item->>'store_order_item_id')::uuid and store_order_id=v_order.id and store_id=v_order.store_id for update;
  if not found then raise exception 'A return item does not belong to this delivered order'; end if;
  v_qty:=nullif(v_item->>'quantity','')::numeric;
  if v_qty is null or v_qty<=0 or v_qty<>round(v_qty,3) then raise exception 'Return quantity must be positive with at most three decimals'; end if;
  select coalesce(sum(ri.requested_quantity),0) into v_already
  from public.customer_order_return_items ri
  join public.customer_order_returns r on r.id=ri.return_id
  where ri.store_order_item_id=v_order_item.id and r.status not in ('rejected','closed');
  if v_qty>greatest(0,coalesce(v_order_item.billed_quantity,0)-v_already) then
   raise exception 'Return quantity exceeds the billed quantity remaining for this item';
  end if;
  insert into public.customer_order_return_items(return_id,store_order_item_id,sku_id,requested_quantity)
  values(v_return_id,v_order_item.id,v_order_item.sku_id,v_qty);
 end loop;
 if not exists(select 1 from public.customer_order_return_items where return_id=v_return_id) then raise exception 'At least one item is required'; end if;
 insert into public.customer_order_return_events(return_id,from_status,to_status,actor_user_id,note)
 values(v_return_id,null,'requested',v_user,nullif(btrim(p_note),''));
 return v_return_id;
end;
$function$;

create or replace function public.respond_lokli_customer_return(
 p_return_id uuid,p_action text,p_note text default null
) returns text language plpgsql security definer set search_path=''
as $function$
declare v_return public.customer_order_returns%rowtype; v_next text;
begin
 if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
 select * into v_return from public.customer_order_returns where id=p_return_id for update;
 if not found then raise exception 'Return request not found'; end if;
 if not private.has_store_permission(v_return.store_id,'orders.manage') then raise exception 'Store order permission required' using errcode='42501'; end if;
 if v_return.status<>'requested' then raise exception 'Only new return requests can be approved or rejected'; end if;
 if p_action not in ('approve','reject') then raise exception 'Unsupported return decision'; end if;
 if p_note is not null and length(btrim(p_note))>1000 then raise exception 'Note is too long'; end if;
 v_next:=case when p_action='approve' then 'approved' else 'rejected' end;
 update public.customer_order_returns set status=v_next,retailer_note=nullif(btrim(p_note),''),updated_at=now() where id=p_return_id;
 insert into public.customer_order_return_events(return_id,from_status,to_status,actor_user_id,note)
 values(p_return_id,v_return.status,v_next,auth.uid(),nullif(btrim(p_note),''));
 return v_next;
end;
$function$;

create or replace function public.inspect_lokli_customer_return(
 p_return_id uuid,p_items jsonb,p_note text default null
) returns jsonb language plpgsql security definer set search_path=''
as $function$
declare
 v_return public.customer_order_returns%rowtype; v_item jsonb; v_row public.customer_order_return_items%rowtype;
 v_qty numeric; v_condition text; v_disposition text; v_movement jsonb; v_movement_id uuid;
 v_batch_number text; v_expiry date; v_total_restock numeric:=0; v_total_quarantine numeric:=0;
begin
 if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
 select * into v_return from public.customer_order_returns where id=p_return_id for update;
 if not found then raise exception 'Return request not found'; end if;
 if not private.has_store_permission(v_return.store_id,'inventory.manage') then raise exception 'Inventory permission required to inspect returned goods' using errcode='42501'; end if;
 if v_return.status<>'approved' then raise exception 'Approve the return before receiving and inspecting goods'; end if;
 if p_items is null or jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)=0 then raise exception 'Inspection lines are required'; end if;
 for v_item in select value from jsonb_array_elements(p_items) loop
  select * into v_row from public.customer_order_return_items where id=(v_item->>'return_item_id')::uuid and return_id=v_return.id for update;
  if not found or v_row.status='inspected' then raise exception 'Return inspection line is invalid or already inspected'; end if;
  v_qty:=nullif(v_item->>'received_quantity','')::numeric;
  v_condition:=v_item->>'condition';
  v_expiry:=nullif(v_item->>'expires_on','')::date;
  if v_qty is null or v_qty<=0 or v_qty>v_row.requested_quantity or v_qty<>round(v_qty,3) then raise exception 'Received quantity must be positive and cannot exceed requested quantity'; end if;
  if v_condition not in ('sealed_good','damaged','expired','broken_seal','wrong_item') then raise exception 'Choose a valid returned item condition'; end if;
  if v_expiry is not null and v_expiry<=((now() at time zone 'Asia/Kolkata')::date) then v_condition:='expired'; end if;
  v_disposition:=case when v_condition='sealed_good' then 'restock' when v_condition='damaged' then 'damaged' when v_condition='expired' then 'expired' else 'quarantine' end;
  update public.customer_order_return_items set received_quantity=v_qty,inspection_condition=v_condition,disposition=v_disposition,
   inspection_note=nullif(left(btrim(v_item->>'note'),500),''),status='inspected' where id=v_row.id;
  if v_disposition='restock' then
   v_movement:=public.record_lokli_inventory_movement(v_return.store_id,v_row.sku_id,'return',v_qty,'customer_order_return',v_row.id,'Inspected sealed customer return '||v_return.return_number);
   select id into v_movement_id from public.inventory_movements where reference_type='customer_order_return' and reference_id=v_row.id and movement_type='return' order by created_at desc limit 1;
   v_batch_number:='RET-'||v_return.return_number||'-'||upper(substr(replace(v_row.id::text,'-',''),1,6));
   insert into public.inventory_batches(store_id,sku_id,batch_number,expires_on,quantity_received,remaining_quantity,source_movement_id)
   values(v_return.store_id,v_row.sku_id,v_batch_number,v_expiry,v_qty,v_qty,v_movement_id);
   v_total_restock:=v_total_restock+v_qty;
  else
   insert into public.store_return_quarantine(return_item_id,store_id,sku_id,quantity,condition,reason,inspected_by)
   values(v_row.id,v_return.store_id,v_row.sku_id,v_qty,v_condition,nullif(left(btrim(v_item->>'note'),500),''),auth.uid());
   v_total_quarantine:=v_total_quarantine+v_qty;
  end if;
 end loop;
 if exists(select 1 from public.customer_order_return_items where return_id=v_return.id and status<>'inspected') then
  raise exception 'Inspect every requested return line before closing this intake';
 end if;
 update public.customer_order_returns set status='inspected',inspected_at=now(),inspected_by=auth.uid(),
  retailer_note=coalesce(nullif(btrim(p_note),''),retailer_note),updated_at=now() where id=v_return.id;
 insert into public.customer_order_return_events(return_id,from_status,to_status,actor_user_id,note,metadata)
 values(v_return.id,'approved','inspected',auth.uid(),nullif(btrim(p_note),''),jsonb_build_object('restocked_quantity',v_total_restock,'quarantined_quantity',v_total_quarantine));
 return jsonb_build_object('return_id',v_return.id,'status','inspected','restocked_quantity',v_total_restock,'quarantined_quantity',v_total_quarantine);
end;
$function$;

revoke all on function public.create_lokli_customer_return_request(uuid,text,text,jsonb) from public,anon;
revoke all on function public.respond_lokli_customer_return(uuid,text,text) from public,anon;
revoke all on function public.inspect_lokli_customer_return(uuid,jsonb,text) from public,anon;
grant execute on function public.create_lokli_customer_return_request(uuid,text,text,jsonb) to authenticated;
grant execute on function public.respond_lokli_customer_return(uuid,text,text) to authenticated;
grant execute on function public.inspect_lokli_customer_return(uuid,jsonb,text) to authenticated;
