create or replace function public.respond_lokli_order_substitution(p_proposal_id uuid,p_decision text)
returns jsonb language plpgsql security definer set search_path=''
as $function$
declare
 v_user uuid := (select auth.uid()); v_proposal public.store_order_substitution_proposals%rowtype;
 v_order public.store_orders%rowtype; v_source public.store_order_items%rowtype; v_inventory public.store_inventory%rowtype;
 v_gross bigint; v_tax bigint; v_net bigint; v_subtotal bigint; v_discount bigint; v_tax_total bigint;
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
  return jsonb_build_object('proposal_id',v_proposal.id,'status','expired');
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
 -- Customer approval is the authorization to reserve this specific proposed quantity.
 -- Update the ledger directly inside this already-authenticated, order-owner-checked transaction;
 -- do not call the retailer-only inventory adjustment RPC as the customer.
 update public.store_inventory set reserved_quantity=reserved_quantity+v_proposal.quantity,updated_at=now()
 where id=v_inventory.id;
 insert into public.inventory_movements(store_id,sku_id,movement_type,quantity,on_hand_delta,reserved_delta,reference_type,reference_id,note,created_by)
 values(v_order.store_id,v_proposal.replacement_sku_id,'reservation',v_proposal.quantity,0,v_proposal.quantity,
 'store_order',v_order.id,'Customer approved replacement; stock reserved',v_user);
 v_gross:=round(v_proposal.quantity*v_proposal.unit_price_paise)::bigint;
 v_tax:=case when v_proposal.gst_rate>0 then round(v_gross-(v_gross/(1+v_proposal.gst_rate/100)))::bigint else 0 end;
 insert into public.store_order_items(store_order_id,store_id,offer_id,sku_id,product_title_snapshot,brand_name_snapshot,sku_code_snapshot,barcode_snapshot,pack_size_snapshot,quantity_unit_snapshot,gst_rate_snapshot,quantity,unit_price_paise,discount_paise,tax_paise,line_total_paise,accepted_quantity,unavailable_quantity,reserved_quantity,fulfilment_status)
 values(v_order.id,v_order.store_id,v_proposal.replacement_offer_id,v_proposal.replacement_sku_id,v_proposal.product_title_snapshot,v_proposal.brand_name_snapshot,v_proposal.sku_code_snapshot,v_proposal.barcode_snapshot,v_proposal.pack_size_snapshot,v_proposal.quantity_unit_snapshot,v_proposal.gst_rate,v_proposal.quantity,v_proposal.unit_price_paise,0,v_tax,v_gross,v_proposal.quantity,0,v_proposal.quantity,'reserved');
 update public.store_order_items set unavailable_quantity=greatest(0,unavailable_quantity-v_proposal.quantity)
 where id=v_source.id;
 update public.store_order_substitution_proposals set status='accepted',customer_decided_at=now(),updated_at=now() where id=v_proposal.id;
 select coalesce(sum(round(oi.accepted_quantity*oi.unit_price_paise)),0)::bigint,
 coalesce(sum(case when oi.discount_paise>0 then least(round(oi.discount_paise*oi.accepted_quantity/nullif(oi.quantity,0)),round(oi.accepted_quantity*oi.unit_price_paise)) else 0 end),0)::bigint,
 coalesce(sum(case when oi.gst_rate_snapshot>0 then round((oi.accepted_quantity*oi.unit_price_paise)-((oi.accepted_quantity*oi.unit_price_paise)/(1+oi.gst_rate_snapshot/100))) else 0 end),0)::bigint
 into v_subtotal,v_discount,v_tax_total from public.store_order_items oi where oi.store_order_id=v_order.id;
 update public.store_orders set item_subtotal_paise=v_subtotal,discount_total_paise=v_discount,tax_total_paise=v_tax_total,
 grand_total_paise=greatest(0,v_subtotal-v_discount+delivery_fee_paise),updated_at=now() where id=v_order.id;
 update public.checkout_groups cg set
 item_subtotal_paise=x.subtotal,discount_total_paise=x.discount,tax_total_paise=x.tax,delivery_total_paise=x.delivery,
 grand_total_paise=greatest(0,x.subtotal-x.discount+x.delivery),updated_at=now()
 from (select coalesce(sum(so.item_subtotal_paise),0)::bigint subtotal,coalesce(sum(so.discount_total_paise),0)::bigint discount,
 coalesce(sum(so.tax_total_paise),0)::bigint tax,coalesce(sum(so.delivery_fee_paise),0)::bigint delivery
 from public.store_orders so where so.checkout_group_id=v_order.checkout_group_id and so.status not in ('rejected','cancelled')) x
 where cg.id=v_order.checkout_group_id;
 insert into public.store_order_events(store_order_id,store_id,event_type,previous_status,new_status,note,metadata,created_by)
 values(v_order.id,v_order.store_id,'substitution_accepted',v_order.status,v_order.status,'Customer approved replacement; stock reserved and bill estimate updated',
 jsonb_build_object('proposal_id',v_proposal.id,'replacement_item_quantity',v_proposal.quantity),v_user);
 return jsonb_build_object('proposal_id',v_proposal.id,'status','accepted','reserved_quantity',v_proposal.quantity,
 'store_order_total_paise',greatest(0,v_subtotal-v_discount+v_order.delivery_fee_paise));
end;
$function$;
revoke all on function public.respond_lokli_order_substitution(uuid,text) from public,anon;
grant execute on function public.respond_lokli_order_substitution(uuid,text) to authenticated;
