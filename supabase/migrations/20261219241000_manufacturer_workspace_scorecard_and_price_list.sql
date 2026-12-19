create or replace function public.get_lokli_company_admin_manufacturer_workspace(p_manufacturer_organization_id uuid)
returns jsonb language plpgsql stable security definer set search_path=''
as $function$
declare v_actor uuid:=auth.uid(); v_result jsonb;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 if not exists(select 1 from private.company_admin_grants g where g.user_id=v_actor and g.grant_status='active' and (g.staff_role='super_admin' or g.permissions @> array['platform.read']::text[])) then raise exception 'Company Admin platform read permission required' using errcode='42501'; end if;
 if not exists(select 1 from private.manufacturer_profiles mp where mp.organization_id=p_manufacturer_organization_id) then raise exception 'Manufacturer profile not found' using errcode='P0002'; end if;
 select jsonb_build_object(
  'compliance_documents',coalesce((select jsonb_agg(to_jsonb(d) order by d.expires_on nulls last,d.created_at desc) from private.manufacturer_compliance_documents d where d.manufacturer_organization_id=p_manufacturer_organization_id),'[]'::jsonb),
  'certificate_alerts',coalesce((select jsonb_agg(jsonb_build_object('id',d.id,'document_name',d.document_name,'expires_on',d.expires_on,'verification_status',d.verification_status,'days_to_expiry',d.expires_on-current_date) order by d.expires_on) from private.manufacturer_compliance_documents d where d.manufacturer_organization_id=p_manufacturer_organization_id and d.expires_on is not null and d.expires_on<=current_date+60 and d.verification_status<>'rejected'),'[]'::jsonb),
  'price_lists',coalesce((select jsonb_agg(jsonb_build_object('id',l.id,'name',l.name,'valid_from',l.valid_from,'valid_until',l.valid_until,'status',l.status,'items',(select count(*)::int from private.manufacturer_price_list_items i where i.price_list_id=l.id)) order by l.created_at desc) from private.manufacturer_price_lists l where l.manufacturer_organization_id=p_manufacturer_organization_id),'[]'::jsonb),
  'warehouses',coalesce((select jsonb_agg(to_jsonb(w) order by w.is_primary desc,w.name) from private.manufacturer_warehouses w where w.manufacturer_organization_id=p_manufacturer_organization_id),'[]'::jsonb),
  'territories',coalesce((select jsonb_agg(to_jsonb(t) order by t.territory_name) from private.manufacturer_territories t where t.manufacturer_organization_id=p_manufacturer_organization_id),'[]'::jsonb),
  'quality_checks',coalesce((select jsonb_agg(to_jsonb(q) order by q.inspected_at desc) from (select * from private.manufacturer_quality_checks where manufacturer_organization_id=p_manufacturer_organization_id order by inspected_at desc limit 50) q),'[]'::jsonb),
  'inventory_batches',coalesce((select jsonb_agg(to_jsonb(b) order by b.expires_on nulls last,b.created_at desc) from (select ib.id,ib.store_id,ib.sku_id,ps.sku_code,p.title as product_name,ib.batch_number,ib.manufactured_on,ib.expires_on,ib.quantity_received,ib.remaining_quantity,ib.unit_cost_paise,ib.created_at from public.inventory_batches ib join public.manufacturer_product_listings mpl on mpl.sku_id=ib.sku_id join public.product_skus ps on ps.id=ib.sku_id join public.products p on p.id=ps.product_id where mpl.manufacturer_organization_id=p_manufacturer_organization_id order by ib.expires_on nulls last,ib.created_at desc limit 100) b),'[]'::jsonb),
  'return_claims',coalesce((select jsonb_agg(to_jsonb(c)||jsonb_build_object('items',(select coalesce(jsonb_agg(to_jsonb(i)),'[]'::jsonb) from private.manufacturer_return_claim_items i where i.claim_id=c.id)) order by c.created_at desc) from (select * from private.manufacturer_return_claims where manufacturer_organization_id=p_manufacturer_organization_id order by created_at desc limit 50) c),'[]'::jsonb),
  'recalls',coalesce((select jsonb_agg(to_jsonb(r)||jsonb_build_object('items',(select coalesce(jsonb_agg(to_jsonb(i)),'[]'::jsonb) from private.manufacturer_product_recall_items i where i.recall_id=r.id)) order by r.created_at desc) from (select * from private.manufacturer_product_recalls where manufacturer_organization_id=p_manufacturer_organization_id order by created_at desc limit 50) r),'[]'::jsonb),
  'credit',(select jsonb_build_object('payment_mode',mp.payment_mode,'credit_days',mp.credit_days,'credit_limit_paise',mp.credit_limit_paise,
   'outstanding_paise',coalesce((select sum(greatest(i.invoice_total_paise-i.paid_amount_paise,0)) from public.purchase_supplier_invoices i join public.purchase_orders po on po.id=i.purchase_order_id where po.supplier_organization_id=p_manufacturer_organization_id),0),
   'overdue_paise',coalesce((select sum(greatest(i.invoice_total_paise-i.paid_amount_paise,0)) from public.purchase_supplier_invoices i join public.purchase_orders po on po.id=i.purchase_order_id where po.supplier_organization_id=p_manufacturer_organization_id and i.due_date<current_date),0),
   'age_1_30_paise',coalesce((select sum(greatest(i.invoice_total_paise-i.paid_amount_paise,0)) from public.purchase_supplier_invoices i join public.purchase_orders po on po.id=i.purchase_order_id where po.supplier_organization_id=p_manufacturer_organization_id and i.due_date between current_date-30 and current_date-1),0),
   'age_31_60_paise',coalesce((select sum(greatest(i.invoice_total_paise-i.paid_amount_paise,0)) from public.purchase_supplier_invoices i join public.purchase_orders po on po.id=i.purchase_order_id where po.supplier_organization_id=p_manufacturer_organization_id and i.due_date between current_date-60 and current_date-31),0),
   'age_61_90_paise',coalesce((select sum(greatest(i.invoice_total_paise-i.paid_amount_paise,0)) from public.purchase_supplier_invoices i join public.purchase_orders po on po.id=i.purchase_order_id where po.supplier_organization_id=p_manufacturer_organization_id and i.due_date between current_date-90 and current_date-61),0),
   'age_over_90_paise',coalesce((select sum(greatest(i.invoice_total_paise-i.paid_amount_paise,0)) from public.purchase_supplier_invoices i join public.purchase_orders po on po.id=i.purchase_order_id where po.supplier_organization_id=p_manufacturer_organization_id and i.due_date<current_date-90),0))
   from private.manufacturer_profiles mp where mp.organization_id=p_manufacturer_organization_id),
  'performance',(select jsonb_build_object(
   'po_count',count(*)::int,
   'cancelled_count',count(*) filter(where po.status in ('cancelled','rejected'))::int,
   'received_count',count(*) filter(where po.received_at is not null)::int,
   'on_time_count',count(*) filter(where po.received_at is not null and po.expected_delivery_date is not null and po.received_at::date<=po.expected_delivery_date)::int,
   'otif_pct',case when count(*) filter(where po.received_at is not null)=0 then null else round(100.0*count(*) filter(where po.received_at is not null and po.expected_delivery_date is not null and po.received_at::date<=po.expected_delivery_date and exists(select 1 from public.purchase_order_items x where x.purchase_order_id=po.id) and not exists(select 1 from public.purchase_order_items x where x.purchase_order_id=po.id and coalesce((select sum(di.quantity_dispatched) from public.purchase_order_dispatch_items di where di.purchase_order_item_id=x.id),0)<x.ordered_quantity))/count(*) filter(where po.received_at is not null),2) end,
   'fill_rate_pct',(select case when coalesce(sum(x.ordered_quantity),0)=0 then null else round(100.0*coalesce(sum((select sum(di.quantity_dispatched) from public.purchase_order_dispatch_items di where di.purchase_order_item_id=x.id)),0)/sum(x.ordered_quantity),2) end from public.purchase_order_items x join public.purchase_orders pox on pox.id=x.purchase_order_id where pox.supplier_organization_id=p_manufacturer_organization_id))
   from public.purchase_orders po where po.supplier_organization_id=p_manufacturer_organization_id)
 ) into v_result;
 return v_result;
end;
$function$;
revoke all on function public.get_lokli_company_admin_manufacturer_workspace(uuid) from public,anon;
grant execute on function public.get_lokli_company_admin_manufacturer_workspace(uuid) to authenticated;

create or replace function public.create_lokli_company_admin_manufacturer_price_list(
 p_manufacturer_organization_id uuid,p_name text,p_valid_from timestamptz,p_valid_until timestamptz,
 p_sku_id uuid,p_retailer_organization_id uuid,p_minimum_quantity numeric,p_unit_price_paise bigint,p_discount_percent numeric
) returns uuid language plpgsql security definer set search_path=''
as $function$
declare v_actor uuid:=auth.uid(); v_list_id uuid; v_listing_id uuid;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 if not exists(select 1 from private.company_admin_grants g where g.user_id=v_actor and g.grant_status='active' and (g.staff_role='super_admin' or g.permissions @> array['platform.manage']::text[])) then raise exception 'Company Admin manufacturer management permission required' using errcode='42501'; end if;
 if p_valid_until is not null and p_valid_until<=p_valid_from then raise exception 'Price list end must be after start' using errcode='22023'; end if;
 if p_minimum_quantity<=0 or p_unit_price_paise<0 or p_discount_percent not between 0 and 100 then raise exception 'Invalid price or volume discount' using errcode='22023'; end if;
 select id into v_listing_id from public.manufacturer_product_listings where manufacturer_organization_id=p_manufacturer_organization_id and sku_id=p_sku_id and availability_status='active';
 if v_listing_id is null then raise exception 'Active manufacturer SKU listing not found' using errcode='P0002'; end if;
 insert into private.manufacturer_price_lists(manufacturer_organization_id,name,valid_from,valid_until,status,created_by)
 values(p_manufacturer_organization_id,btrim(p_name),p_valid_from,p_valid_until,'active',v_actor) returning id into v_list_id;
 insert into private.manufacturer_price_list_items(price_list_id,manufacturer_product_listing_id,retailer_organization_id,minimum_quantity,unit_price_paise,discount_percent)
 values(v_list_id,v_listing_id,p_retailer_organization_id,p_minimum_quantity,p_unit_price_paise,p_discount_percent);
 insert into private.company_admin_audit_events(actor_user_id,target_user_id,action,reason,before_state,after_state)
 values(v_actor,null,'company_admin.manufacturer_price_list_create','Manufacturer price list created',null,jsonb_build_object('manufacturer_organization_id',p_manufacturer_organization_id,'price_list_id',v_list_id,'sku_id',p_sku_id,'retailer_organization_id',p_retailer_organization_id));
 return v_list_id;
end;$function$;
revoke all on function public.create_lokli_company_admin_manufacturer_price_list(uuid,text,timestamptz,timestamptz,uuid,uuid,numeric,bigint,numeric) from public,anon;
grant execute on function public.create_lokli_company_admin_manufacturer_price_list(uuid,text,timestamptz,timestamptz,uuid,uuid,numeric,bigint,numeric) to authenticated;
