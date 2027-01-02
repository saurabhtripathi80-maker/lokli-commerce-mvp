-- Customer-approved substitutions and order lifecycle safeguards.
create table if not exists public.store_order_substitution_proposals (
  id uuid primary key default gen_random_uuid(),
  store_order_id uuid not null,
  store_id uuid not null,
  source_order_item_id uuid not null references public.store_order_items(id) on delete restrict,
  replacement_sku_id uuid not null references public.product_skus(id) on delete restrict,
  replacement_offer_id uuid not null references public.store_product_offers(id) on delete restrict,
  quantity numeric(14,3) not null check (quantity > 0),
  unit_price_paise bigint not null check (unit_price_paise >= 0),
  gst_rate numeric(5,2) not null default 0 check (gst_rate between 0 and 100),
  product_title_snapshot text not null,
  brand_name_snapshot text,
  sku_code_snapshot text not null,
  barcode_snapshot text,
  pack_size_snapshot text,
  quantity_unit_snapshot text not null,
  status text not null default 'pending' check (status in ('pending','accepted','rejected','expired','superseded')),
  customer_decided_at timestamptz,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (store_order_id,store_id) references public.store_orders(id,store_id) on delete restrict
);
create index if not exists store_order_substitution_order_idx on public.store_order_substitution_proposals(store_order_id,status,created_at desc);
create unique index if not exists store_order_substitution_one_pending_source_idx on public.store_order_substitution_proposals(source_order_item_id) where status='pending';
alter table public.store_order_substitution_proposals enable row level security;
revoke all on public.store_order_substitution_proposals from anon,authenticated;
grant select on public.store_order_substitution_proposals to authenticated;
drop policy if exists "Customer or store team reads substitution proposals" on public.store_order_substitution_proposals;
create policy "Customer or store team reads substitution proposals"
on public.store_order_substitution_proposals for select to authenticated
using (
  exists(select 1 from public.store_orders so where so.id=store_order_id and so.customer_id=(select auth.uid()))
  or private.has_store_permission(store_id,'orders.read')
);

create or replace function public.get_lokli_order_substitution_catalog(p_store_order_id uuid,p_source_order_item_id uuid)
returns table(sku_id uuid,offer_id uuid,product_title text,brand_name text,sku_code text,barcode text,pack_size text,quantity_unit text,gst_rate numeric,selling_price_paise bigint,available_quantity numeric)
language plpgsql security definer set search_path=''
as $function$
declare v_user uuid := (select auth.uid()); v_store uuid;
begin
 if v_user is null then raise exception 'Authentication required' using errcode='42501'; end if;
 select so.store_id into v_store from public.store_orders so
 where so.id=p_store_order_id and so.status in ('accepted','preparing') and so.billing_status='not_billed'
 and private.has_store_permission(so.store_id,'orders.manage');
 if v_store is null then raise exception 'Order cannot be modified or permission denied.' using errcode='42501'; end if;
 if not exists(select 1 from public.store_order_items oi where oi.id=p_source_order_item_id and oi.store_order_id=p_store_order_id and oi.store_id=v_store and oi.unavailable_quantity>0) then
  raise exception 'Source item has no unavailable quantity.' using errcode='22023';
 end if;
 return query
 select ps.id,spo.id,p.title,p.brand_name,ps.sku_code,ps.barcode,ps.pack_size_label,ps.quantity_unit,ps.gst_rate,spo.selling_price_paise,
 greatest(0,coalesce(si.on_hand_quantity,0)-coalesce(si.reserved_quantity,0))
 from public.store_product_offers spo
 join public.product_skus ps on ps.id=spo.sku_id
 join public.products p on p.id=ps.product_id
 join public.stores s on s.id=spo.store_id
 join public.organizations o on o.id=s.organization_id
 left join public.store_inventory si on si.store_id=spo.store_id and si.sku_id=spo.sku_id
 where spo.store_id=v_store and spo.status='published' and spo.available_for_sale
 and ps.status='active' and p.status='active' and s.status='active' and o.status='active'
 and greatest(0,coalesce(si.on_hand_quantity,0)-coalesce(si.reserved_quantity,0))>0
 and ps.id<>(select oi.sku_id from public.store_order_items oi where oi.id=p_source_order_item_id)
 order by p.title,ps.sku_code;
end;
$function$;

create or replace function public.create_lokli_order_substitution(
 p_store_order_id uuid,p_source_order_item_id uuid,p_replacement_sku_id uuid,p_quantity numeric
) returns jsonb language plpgsql security definer set search_path=''
as $function$
declare
 v_user uuid := (select auth.uid()); v_order public.store_orders%rowtype; v_source public.store_order_items%rowtype;
 v_offer public.store_product_offers%rowtype; v_sku public.product_skus%rowtype; v_product public.products%rowtype;
 v_available numeric; v_id uuid;
begin
 if v_user is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if p_store_order_id is null or p_source_order_item_id is null or p_replacement_sku_id is null or p_quantity is null or p_quantity<=0 or p_quantity<>round(p_quantity,3) then
  raise exception 'Choose a replacement and a valid quantity (up to 3 decimals).' using errcode='22023';
 end if;
 select * into v_order from public.store_orders where id=p_store_order_id for update;
 if not found or not private.has_store_permission(v_order.store_id,'orders.manage') then raise exception 'Order permission denied.' using errcode='42501'; end if;
 if v_order.status not in ('accepted','preparing') or v_order.billing_status<>'not_billed' then raise exception 'Substitutions are closed after billing or dispatch.' using errcode='23514'; end if;
 select * into v_source from public.store_order_items where id=p_source_order_item_id and store_order_id=v_order.id and store_id=v_order.store_id for update;
 if not found or v_source.unavailable_quantity<=0 then raise exception 'Source item has no unavailable quantity.' using errcode='22023'; end if;
 if p_quantity>v_source.unavailable_quantity then raise exception 'Replacement quantity cannot exceed unavailable quantity (%).',v_source.unavailable_quantity using errcode='22023'; end if;
 if exists(select 1 from public.store_order_substitution_proposals where source_order_item_id=v_source.id and status='pending') then raise exception 'A substitution proposal is already awaiting customer response.' using errcode='23505'; end if;
 select * into v_offer from public.store_product_offers where store_id=v_order.store_id and sku_id=p_replacement_sku_id and status='published' and available_for_sale for share;
 if not found then raise exception 'Replacement is not published by this store.' using errcode='P0002'; end if;
 select * into v_sku from public.product_skus where id=p_replacement_sku_id and status='active';
 select * into v_product from public.products where id=v_sku.product_id and status='active';
 if not found then raise exception 'Replacement SKU is inactive.' using errcode='P0002'; end if;
 if p_replacement_sku_id=v_source.sku_id then raise exception 'Choose a different replacement product.' using errcode='22023'; end if;
 select greatest(0,coalesce(on_hand_quantity,0)-coalesce(reserved_quantity,0)) into v_available
 from public.store_inventory where store_id=v_order.store_id and sku_id=p_replacement_sku_id for update;
 if not found then v_available:=0; end if;
 if v_available<p_quantity then raise exception 'Only % units of the replacement are available.',v_available using errcode='22023'; end if;
 insert into public.store_order_substitution_proposals(
 store_order_id,store_id,source_order_item_id,replacement_sku_id,replacement_offer_id,quantity,unit_price_paise,gst_rate,
 product_title_snapshot,brand_name_snapshot,sku_code_snapshot,barcode_snapshot,pack_size_snapshot,quantity_unit_snapshot,created_by
 ) values(v_order.id,v_order.store_id,v_source.id,v_sku.id,v_offer.id,p_quantity,v_offer.selling_price_paise,v_sku.gst_rate,
 v_product.title,v_product.brand_name,v_sku.sku_code,v_sku.barcode,v_sku.pack_size_label,v_sku.quantity_unit,v_user)
 returning id into v_id;
 insert into public.store_order_events(store_order_id,store_id,event_type,previous_status,new_status,note,metadata,created_by)
 values(v_order.id,v_order.store_id,'substitution_proposed',v_order.status,v_order.status,'Replacement option sent for customer approval',
 jsonb_build_object('proposal_id',v_id,'source_item_id',v_source.id,'replacement_sku_id',v_sku.id,'quantity',p_quantity),v_user);
 return jsonb_build_object('proposal_id',v_id,'status','pending','quantity',p_quantity,'unit_price_paise',v_offer.selling_price_paise);
end;
$function$;

create or replace function public.respond_lokli_order_substitution(p_proposal_id uuid,p_decision text)
returns jsonb language plpgsql security definer set search_path=''
as $function$
declare
 v_user uuid := (select auth.uid()); v_proposal public.store_order_substitution_proposals%rowtype;
 v_order public.store_orders%rowtype; v_source public.store_order_items%rowtype; v_inventory public.store_inventory%rowtype;
 v_gross bigint; v_tax bigint; v_net bigint; v_subtotal bigint; v_discount bigint; v_tax_total bigint; v_group public.checkout_groups%rowtype;
begin
 if v_user is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if p_decision not in ('accept','reject') then raise exception 'Choose accept or reject.' using errcode='22023'; end if;
 select * into v_proposal from public.store_order_substitution_proposals where id=p_proposal_id for update;
 if not found then raise exception 'Substitution proposal not found.' using errcode='P0002'; end if;
 select * into v_order from public.store_orders where id=v_proposal.store_order_id for update;
 if v_order.customer_id<>v_user then raise exception 'Only the customer who placed this order can respond.' using errcode='42501'; end if;
 if v_proposal.status<>'pending' then raise exception 'This proposal has already been answered.' using errcode='23514'; end if;
 if v_order.status not in ('accepted','preparing') or v_order.billing_status<>'not_billed' then
  update public.store_order_substitution_proposals set status='expired',updated_at=now() where id=v_proposal.id;
  raise exception 'This proposal has expired because the order has moved forward.' using errcode='23514';
 end if;
 select * into v_source from public.store_order_items where id=v_proposal.source_order_item_id for update;
 if p_decision='reject' then
  update public.store_order_substitution_proposals set status='rejected',customer_decided_at=now(),updated_at=now() where id=v_proposal.id;
  insert into public.store_order_events(store_order_id,store_id,event_type,previous_status,new_status,note,metadata,created_by)
  values(v_order.id,v_order.store_id,'substitution_rejected',v_order.status,v_order.status,'Customer declined the suggested replacement',jsonb_build_object('proposal_id',v_proposal.id),v_user);
  return jsonb_build_object('proposal_id',v_proposal.id,'status','rejected');
 end if;
 select * into v_inventory from public.store_inventory where store_id=v_order.store_id and sku_id=v_proposal.replacement_sku_id for update;
 if not found or v_inventory.on_hand_quantity-v_inventory.reserved_quantity<v_proposal.quantity then
  raise exception 'Replacement stock is no longer available. Please ask the store for another option.' using errcode='23514';
 end if;
 perform public.record_lokli_inventory_movement(v_order.store_id,v_proposal.replacement_sku_id,'reservation',v_proposal.quantity,'store_order',v_order.id,'Customer approved replacement; stock reserved');
 v_gross:=round(v_proposal.quantity*v_proposal.unit_price_paise)::bigint;
 v_tax:=case when v_proposal.gst_rate>0 then round(v_gross-(v_gross/(1+v_proposal.gst_rate/100)))::bigint else 0 end;
 insert into public.store_order_items(store_order_id,store_id,offer_id,sku_id,product_title_snapshot,brand_name_snapshot,sku_code_snapshot,barcode_snapshot,pack_size_snapshot,quantity_unit_snapshot,gst_rate_snapshot,quantity,unit_price_paise,discount_paise,tax_paise,line_total_paise,accepted_quantity,unavailable_quantity,reserved_quantity,fulfilment_status)
 values(v_order.id,v_order.store_id,v_proposal.replacement_offer_id,v_proposal.replacement_sku_id,v_proposal.product_title_snapshot,v_proposal.brand_name_snapshot,v_proposal.sku_code_snapshot,v_proposal.barcode_snapshot,v_proposal.pack_size_snapshot,v_proposal.quantity_unit_snapshot,v_proposal.gst_rate,v_proposal.quantity,v_proposal.unit_price_paise,0,v_tax,v_gross,v_proposal.quantity,0,v_proposal.quantity,'reserved');
 update public.store_order_items set unavailable_quantity=greatest(0,unavailable_quantity-v_proposal.quantity),
 fulfilment_status=case when accepted_quantity>0 then 'partially_available' else 'unavailable' end
 where id=v_source.id;
 update public.store_order_substitution_proposals set status='accepted',customer_decided_at=now(),updated_at=now() where id=v_proposal.id;
 -- Recalculate this store's estimate from quantities accepted for fulfilment; POS remains the final bill authority.
 select coalesce(sum(round(oi.accepted_quantity*oi.unit_price_paise)),0)::bigint,
 coalesce(sum(case when oi.discount_paise>0 then least(round(oi.discount_paise*oi.accepted_quantity/nullif(oi.quantity,0)),round(oi.accepted_quantity*oi.unit_price_paise)) else 0 end),0)::bigint,
 coalesce(sum(case when oi.gst_rate_snapshot>0 then round((oi.accepted_quantity*oi.unit_price_paise)-((oi.accepted_quantity*oi.unit_price_paise)/(1+oi.gst_rate_snapshot/100))) else 0 end),0)::bigint
 into v_subtotal,v_discount,v_tax_total from public.store_order_items oi where oi.store_order_id=v_order.id;
 update public.store_orders set item_subtotal_paise=v_subtotal,discount_total_paise=v_discount,tax_total_paise=v_tax_total,
 grand_total_paise=greatest(0,v_subtotal-v_discount+delivery_fee_paise),updated_at=now() where id=v_order.id;
 select * into v_group from public.checkout_groups where id=v_order.checkout_group_id for update;
 update public.checkout_groups cg set
 item_subtotal_paise=x.subtotal,discount_total_paise=x.discount,tax_total_paise=x.tax,delivery_total_paise=x.delivery,
 grand_total_paise=greatest(0,x.subtotal-x.discount+x.delivery),updated_at=now()
 from (select coalesce(sum(so.item_subtotal_paise),0)::bigint subtotal,coalesce(sum(so.discount_total_paise),0)::bigint discount,
 coalesce(sum(so.tax_total_paise),0)::bigint tax,coalesce(sum(so.delivery_fee_paise),0)::bigint delivery
 from public.store_orders so where so.checkout_group_id=v_order.checkout_group_id) x where cg.id=v_order.checkout_group_id;
 insert into public.store_order_events(store_order_id,store_id,event_type,previous_status,new_status,note,metadata,created_by)
 values(v_order.id,v_order.store_id,'substitution_accepted',v_order.status,v_order.status,'Customer approved replacement; stock reserved and bill estimate updated',
 jsonb_build_object('proposal_id',v_proposal.id,'replacement_item_quantity',v_proposal.quantity),v_user);
 return jsonb_build_object('proposal_id',v_proposal.id,'status','accepted','reserved_quantity',v_proposal.quantity,'store_order_total_paise',greatest(0,v_subtotal-v_discount+v_order.delivery_fee_paise));
end;
$function$;

-- Lifecycle hardening: do not allow a retailer to cancel after billing or dispatch; existing guards remain authoritative.
revoke all on function public.get_lokli_order_substitution_catalog(uuid,uuid) from public,anon;
revoke all on function public.create_lokli_order_substitution(uuid,uuid,uuid,numeric) from public,anon;
revoke all on function public.respond_lokli_order_substitution(uuid,text) from public,anon;
grant execute on function public.get_lokli_order_substitution_catalog(uuid,uuid) to authenticated;
grant execute on function public.create_lokli_order_substitution(uuid,uuid,uuid,numeric) to authenticated;
grant execute on function public.respond_lokli_order_substitution(uuid,text) to authenticated;
