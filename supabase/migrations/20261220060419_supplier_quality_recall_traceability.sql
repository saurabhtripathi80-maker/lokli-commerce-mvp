create table if not exists public.supplier_grn_quality_checks (
 id uuid primary key default gen_random_uuid(),
 goods_receipt_item_id uuid not null references public.purchase_goods_receipt_items(id) on delete restrict,
 purchase_order_id uuid not null references public.purchase_orders(id) on delete restrict,
 supplier_organization_id uuid not null references public.organizations(id) on delete restrict,
 buyer_organization_id uuid not null references public.organizations(id) on delete restrict,
 check_type text not null check(check_type in ('visual','quantity','temperature','expiry','packaging','documents','lab_test','other')),
 outcome text not null check(outcome in ('pass','hold','fail')),
 checked_quantity numeric(14,3) not null check(checked_quantity>0),
 passed_quantity numeric(14,3) not null default 0 check(passed_quantity>=0),
 failed_quantity numeric(14,3) not null default 0 check(failed_quantity>=0),
 findings text not null check(length(btrim(findings)) between 3 and 2000),
 evidence_reference text,
 checked_by_organization_id uuid not null references public.organizations(id),
 checked_by_organization_type text not null check(checked_by_organization_type in ('supplier','retailer')),
 checked_by uuid not null references auth.users(id),
 created_at timestamptz not null default now(),
 check(passed_quantity+failed_quantity<=checked_quantity)
);
create index if not exists supplier_grn_quality_checks_supplier_idx on public.supplier_grn_quality_checks(supplier_organization_id,created_at desc);
create index if not exists supplier_grn_quality_checks_buyer_idx on public.supplier_grn_quality_checks(buyer_organization_id,created_at desc);
create table if not exists public.supplier_product_recalls (
 id uuid primary key default gen_random_uuid(),
 recall_number text not null unique,
 supplier_organization_id uuid not null references public.organizations(id) on delete restrict,
 sku_id uuid not null references public.product_skus(id) on delete restrict,
 batch_number text not null check(length(btrim(batch_number)) between 1 and 100),
 severity text not null check(severity in ('low','medium','high','critical')),
 status text not null default 'issued' check(status in ('issued','investigating','resolved','closed')),
 reason text not null check(reason in ('quality_defect','contamination_risk','lab_failure','label_error','expiry_error','regulatory_notice','other')),
 description text not null check(length(btrim(description)) between 3 and 2000),
 evidence_reference text,
 initiated_by uuid not null references auth.users(id),
 resolved_by uuid references auth.users(id),
 resolved_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table if not exists public.supplier_product_recall_lots (
 id uuid primary key default gen_random_uuid(),
 recall_id uuid not null references public.supplier_product_recalls(id) on delete cascade,
 supplier_organization_id uuid not null references public.organizations(id) on delete restrict,
 source_type text not null check(source_type in ('supplier_warehouse','retailer_inventory')),
 source_record_id uuid not null,
 organization_id uuid not null references public.organizations(id) on delete restrict,
 organization_type text not null check(organization_type in ('supplier','retailer')),
 location_label text,
 quantity_at_issue numeric(14,3) not null check(quantity_at_issue>=0),
 status text not null default 'pending' check(status in ('pending','acknowledged','segregated','returned','cleared')),
 response_note text,
 responded_by uuid references auth.users(id),
 responded_at timestamptz,
 created_at timestamptz not null default now(),
 unique(recall_id,source_type,source_record_id)
);
create index if not exists supplier_product_recalls_supplier_status_idx on public.supplier_product_recalls(supplier_organization_id,status,created_at desc);
create index if not exists supplier_product_recall_lots_recall_idx on public.supplier_product_recall_lots(recall_id,status);
create index if not exists supplier_product_recall_lots_org_idx on public.supplier_product_recall_lots(organization_id,status);
alter table public.supplier_grn_quality_checks enable row level security;
alter table public.supplier_product_recalls enable row level security;
alter table public.supplier_product_recall_lots enable row level security;
drop policy if exists supplier_grn_quality_checks_party_read on public.supplier_grn_quality_checks;
create policy supplier_grn_quality_checks_party_read on public.supplier_grn_quality_checks for select to authenticated
using(private.is_lokli_org_member(supplier_organization_id,'supplier') or private.is_lokli_org_member(buyer_organization_id,'retailer'));
drop policy if exists supplier_product_recalls_party_read on public.supplier_product_recalls;
create policy supplier_product_recalls_party_read on public.supplier_product_recalls for select to authenticated
using(private.is_lokli_org_member(supplier_organization_id,'supplier') or exists(
 select 1 from public.supplier_product_recall_lots l where l.recall_id=id
 and private.is_lokli_org_member(l.organization_id,l.organization_type)
));
drop policy if exists supplier_product_recall_lots_party_read on public.supplier_product_recall_lots;
create policy supplier_product_recall_lots_party_read on public.supplier_product_recall_lots for select to authenticated
using(private.is_lokli_org_member(supplier_organization_id,'supplier') or private.is_lokli_org_member(organization_id,organization_type));
revoke all on public.supplier_grn_quality_checks,public.supplier_product_recalls,public.supplier_product_recall_lots from anon,authenticated;
grant select on public.supplier_grn_quality_checks,public.supplier_product_recalls,public.supplier_product_recall_lots to authenticated;
create or replace function public.record_lokli_supplier_grn_quality_check(p_goods_receipt_item_id uuid,p_check_type text,p_outcome text,p_checked_quantity numeric,p_passed_quantity numeric,p_failed_quantity numeric,p_findings text,p_evidence_reference text default null)
returns uuid language plpgsql security definer set search_path=''
as $function$
declare v_item public.purchase_goods_receipt_items%rowtype;v_receipt public.purchase_goods_receipts%rowtype;v_po public.purchase_orders%rowtype;v_actor_org uuid;v_actor_type text;v_id uuid;
begin
 if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
 select * into v_item from public.purchase_goods_receipt_items where id=p_goods_receipt_item_id;
 if not found then raise exception 'GRN item not found'; end if;
 select * into v_receipt from public.purchase_goods_receipts where id=v_item.goods_receipt_id;
 select * into v_po from public.purchase_orders where id=v_receipt.purchase_order_id;
 if private.is_lokli_org_member(v_po.supplier_organization_id,'supplier') then v_actor_org:=v_po.supplier_organization_id;v_actor_type:='supplier';
 elsif private.is_lokli_org_member(v_po.buyer_organization_id,'retailer') then v_actor_org:=v_po.buyer_organization_id;v_actor_type:='retailer';
 else raise exception 'Only the linked supplier or retailer can record a GRN quality check' using errcode='42501'; end if;
 if p_check_type not in ('visual','quantity','temperature','expiry','packaging','documents','lab_test','other')
  or p_outcome not in ('pass','hold','fail') or p_checked_quantity is null or p_checked_quantity<=0 or p_checked_quantity>v_item.quantity_received
  or coalesce(p_passed_quantity,0)<0 or coalesce(p_failed_quantity,0)<0 or coalesce(p_passed_quantity,0)+coalesce(p_failed_quantity,0)>p_checked_quantity
  or p_findings is null or length(btrim(p_findings)) not between 3 and 2000 then raise exception 'Enter valid inspection type, outcome, quantities and findings'; end if;
 insert into public.supplier_grn_quality_checks(goods_receipt_item_id,purchase_order_id,supplier_organization_id,buyer_organization_id,check_type,outcome,checked_quantity,passed_quantity,failed_quantity,findings,evidence_reference,checked_by_organization_id,checked_by_organization_type,checked_by)
 values(v_item.id,v_po.id,v_po.supplier_organization_id,v_po.buyer_organization_id,p_check_type,p_outcome,p_checked_quantity,coalesce(p_passed_quantity,0),coalesce(p_failed_quantity,0),btrim(p_findings),nullif(btrim(p_evidence_reference),''),v_actor_org,v_actor_type,auth.uid()) returning id into v_id;
 return v_id;
end;
$function$;
create or replace function public.create_lokli_supplier_product_recall(p_supplier_organization_id uuid,p_sku_id uuid,p_batch_number text,p_severity text,p_reason text,p_description text,p_evidence_reference text default null)
returns uuid language plpgsql security definer set search_path=''
as $function$
declare v_supplier_id uuid:=p_supplier_organization_id;v_recall_id uuid;v_recall_number text;v_count integer;
begin
 if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if not private.is_lokli_org_member(v_supplier_id,'supplier') or private.is_lokli_manufacturer_organization(v_supplier_id) then raise exception 'Active supplier organisation membership required' using errcode='42501'; end if;
 if not exists(select 1 from public.product_skus where id=p_sku_id) then raise exception 'SKU not found'; end if;
 if p_batch_number is null or length(btrim(p_batch_number)) not between 1 and 100 or p_severity not in ('low','medium','high','critical')
  or p_reason not in ('quality_defect','contamination_risk','lab_failure','label_error','expiry_error','regulatory_notice','other')
  or p_description is null or length(btrim(p_description)) not between 3 and 2000 then raise exception 'Enter valid batch, severity, recall reason and description'; end if;
 if not exists(select 1 from public.supplier_warehouse_stock where supplier_organization_id=v_supplier_id and sku_id=p_sku_id and batch_number=btrim(p_batch_number))
  and not exists(select 1 from public.inventory_batches ib join public.purchase_goods_receipt_items gri on gri.id=ib.goods_receipt_item_id join public.purchase_goods_receipts gr on gr.id=gri.goods_receipt_id join public.purchase_orders po on po.id=gr.purchase_order_id
   where po.supplier_organization_id=v_supplier_id and ib.sku_id=p_sku_id and ib.batch_number=btrim(p_batch_number)) then raise exception 'This SKU and batch are not traceable to the supplier warehouse or a retailer GRN'; end if;
 v_recall_number:='RCL-'||to_char(clock_timestamp(),'YYMMDD')||'-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,6));
 insert into public.supplier_product_recalls(recall_number,supplier_organization_id,sku_id,batch_number,severity,reason,description,evidence_reference,initiated_by)
 values(v_recall_number,v_supplier_id,p_sku_id,btrim(p_batch_number),p_severity,p_reason,btrim(p_description),nullif(btrim(p_evidence_reference),''),auth.uid()) returning id into v_recall_id;
 insert into public.supplier_product_recall_lots(recall_id,supplier_organization_id,source_type,source_record_id,organization_id,organization_type,location_label,quantity_at_issue)
 select v_recall_id,v_supplier_id,'supplier_warehouse',s.id,v_supplier_id,'supplier',w.name,greatest(s.available_quantity-s.reserved_quantity,0)
 from public.supplier_warehouse_stock s join public.supplier_warehouses w on w.id=s.warehouse_id where s.supplier_organization_id=v_supplier_id and s.sku_id=p_sku_id and s.batch_number=btrim(p_batch_number)
 on conflict(recall_id,source_type,source_record_id) do nothing;
 insert into public.supplier_product_recall_lots(recall_id,supplier_organization_id,source_type,source_record_id,organization_id,organization_type,location_label,quantity_at_issue)
 select v_recall_id,v_supplier_id,'retailer_inventory',ib.id,st.organization_id,'retailer',st.name,ib.remaining_quantity
 from public.inventory_batches ib join public.purchase_goods_receipt_items gri on gri.id=ib.goods_receipt_item_id join public.purchase_goods_receipts gr on gr.id=gri.goods_receipt_id
 join public.purchase_orders po on po.id=gr.purchase_order_id join public.stores st on st.id=ib.store_id
 where po.supplier_organization_id=v_supplier_id and ib.sku_id=p_sku_id and ib.batch_number=btrim(p_batch_number) and ib.remaining_quantity>0
 on conflict(recall_id,source_type,source_record_id) do nothing;
 select count(*) into v_count from public.supplier_product_recall_lots where recall_id=v_recall_id;
 if v_count=0 then raise exception 'No affected warehouse or retailer inventory lots were found'; end if;
 return v_recall_id;
end;
$function$;
create or replace function public.respond_lokli_supplier_recall_lot(p_lot_id uuid,p_action text,p_note text default null)
returns text language plpgsql security definer set search_path=''
as $function$
declare v_lot public.supplier_product_recall_lots%rowtype;v_next text;
begin
 if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
 select * into v_lot from public.supplier_product_recall_lots where id=p_lot_id for update;
 if not found then raise exception 'Recall lot not found'; end if;
 if not private.is_lokli_org_member(v_lot.organization_id,v_lot.organization_type) then raise exception 'Only the affected supplier or retailer organisation can update this lot' using errcode='42501'; end if;
 v_next:=case p_action when 'acknowledge' then 'acknowledged' when 'segregate' then 'segregated' when 'return' then 'returned' when 'clear' then 'cleared' else null end;
 if v_next is null then raise exception 'Unsupported recall lot action'; end if;
 if p_action='acknowledge' and v_lot.status<>'pending' then raise exception 'Only pending recall lots can be acknowledged'; end if;
 if p_action in ('segregate','return') and v_lot.status not in ('pending','acknowledged','segregated') then raise exception 'This recall lot is already resolved'; end if;
 if p_action='clear' and v_lot.status not in ('acknowledged','segregated') then raise exception 'A recall lot must be acknowledged or segregated before it can be cleared'; end if;
 update public.supplier_product_recall_lots set status=v_next,response_note=coalesce(nullif(btrim(p_note),''),response_note),responded_by=auth.uid(),responded_at=now() where id=p_lot_id;
 return v_next;
end;
$function$;
create or replace function public.update_lokli_supplier_recall_status(p_recall_id uuid,p_action text)
returns text language plpgsql security definer set search_path=''
as $function$
declare v_recall public.supplier_product_recalls%rowtype;v_next text;
begin
 if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
 select * into v_recall from public.supplier_product_recalls where id=p_recall_id for update;
 if not found then raise exception 'Recall not found'; end if;
 if not private.is_lokli_org_member(v_recall.supplier_organization_id,'supplier') then raise exception 'Only the supplier can update recall status' using errcode='42501'; end if;
 v_next:=case p_action when 'investigate' then 'investigating' when 'resolve' then 'resolved' when 'close' then 'closed' else null end;
 if v_next is null then raise exception 'Unsupported recall status action'; end if;
 if p_action='investigate' and v_recall.status<>'issued' then raise exception 'Only issued recalls can enter investigation'; end if;
 if p_action='resolve' and v_recall.status not in ('issued','investigating') then raise exception 'Only open recalls can be resolved'; end if;
 if p_action='close' and v_recall.status<>'resolved' then raise exception 'Resolve the recall before closing it'; end if;
 if p_action='close' and exists(select 1 from public.supplier_product_recall_lots where recall_id=p_recall_id and status not in ('returned','cleared')) then raise exception 'All affected lots must be returned or cleared before closing the recall'; end if;
 update public.supplier_product_recalls set status=v_next,resolved_by=case when p_action in ('resolve','close') then auth.uid() else resolved_by end,resolved_at=case when p_action in ('resolve','close') then now() else resolved_at end,updated_at=now() where id=p_recall_id;
 return v_next;
end;
$function$;
revoke all on function public.record_lokli_supplier_grn_quality_check(uuid,text,text,numeric,numeric,numeric,text,text) from public,anon;
revoke all on function public.create_lokli_supplier_product_recall(uuid,uuid,text,text,text,text,text) from public,anon;
revoke all on function public.respond_lokli_supplier_recall_lot(uuid,text,text) from public,anon;
revoke all on function public.update_lokli_supplier_recall_status(uuid,text) from public,anon;
grant execute on function public.record_lokli_supplier_grn_quality_check(uuid,text,text,numeric,numeric,numeric,text,text) to authenticated;
grant execute on function public.create_lokli_supplier_product_recall(uuid,uuid,text,text,text,text,text) to authenticated;
grant execute on function public.respond_lokli_supplier_recall_lot(uuid,text,text) to authenticated;
grant execute on function public.update_lokli_supplier_recall_status(uuid,text) to authenticated;
