create table if not exists public.supplier_operational_notifications (
 id uuid primary key default gen_random_uuid(),
 recipient_user_id uuid not null references auth.users(id) on delete cascade,
 organization_id uuid not null references public.organizations(id) on delete cascade,
 organization_type text not null check(organization_type in ('supplier','retailer')),
 event_type text not null check(event_type in ('purchase_order_received','purchase_order_status_updated','supplier_dispatch_created','retailer_grn_received','supplier_invoice_submitted','supplier_invoice_reviewed','return_claim_received','return_claim_updated','quality_check_recorded','batch_recall_action_required','batch_recall_response','untracked_dispatch')),
 entity_type text not null,entity_id uuid not null,
 title text not null check(length(title) between 1 and 160),
 body text not null check(length(body) between 1 and 500),
 target_path text not null check(target_path in ('/supplier','/retailer/purchasing','/retailer/inventory','/retailer/suppliers')),
 metadata jsonb not null default '{}'::jsonb,dedupe_key text not null unique,
 created_at timestamptz not null default now(),read_at timestamptz
);
create index if not exists supplier_operational_notifications_recipient_idx on public.supplier_operational_notifications(recipient_user_id,created_at desc);
create index if not exists supplier_operational_notifications_org_idx on public.supplier_operational_notifications(organization_id,created_at desc);
alter table public.supplier_operational_notifications enable row level security;
drop policy if exists supplier_operational_notifications_read_own on public.supplier_operational_notifications;
create policy supplier_operational_notifications_read_own on public.supplier_operational_notifications for select to authenticated
using(recipient_user_id=(select auth.uid()) and private.is_lokli_org_member(organization_id,organization_type));
drop policy if exists supplier_operational_notifications_update_own on public.supplier_operational_notifications;
create policy supplier_operational_notifications_update_own on public.supplier_operational_notifications for update to authenticated
using(recipient_user_id=(select auth.uid()) and private.is_lokli_org_member(organization_id,organization_type))
with check(recipient_user_id=(select auth.uid()) and private.is_lokli_org_member(organization_id,organization_type));
revoke all on public.supplier_operational_notifications from anon,authenticated;
grant select on public.supplier_operational_notifications to authenticated;
grant update(read_at) on public.supplier_operational_notifications to authenticated;
create or replace function private.emit_lokli_supplier_operational_notification(p_org_id uuid,p_org_type text,p_event_type text,p_entity_type text,p_entity_id uuid,p_title text,p_body text,p_target_path text,p_metadata jsonb default '{}'::jsonb,p_dedupe_suffix text default null)
returns void language plpgsql security definer set search_path=''
as $function$
declare v_recipient record;v_key text;
begin
 if p_org_id is null or p_org_type not in ('supplier','retailer') or p_entity_id is null then return; end if;
 for v_recipient in select distinct m.user_id from public.organization_memberships m join public.organizations o on o.id=m.organization_id
  where m.organization_id=p_org_id and m.status='active' and m.role in ('owner','admin','manager') and o.organization_type=p_org_type
 loop
  v_key:=concat_ws(':',p_event_type,p_entity_type,p_entity_id::text,p_org_id::text,v_recipient.user_id::text,coalesce(p_dedupe_suffix,''));
  insert into public.supplier_operational_notifications(recipient_user_id,organization_id,organization_type,event_type,entity_type,entity_id,title,body,target_path,metadata,dedupe_key)
  values(v_recipient.user_id,p_org_id,p_org_type,p_event_type,p_entity_type,p_entity_id,left(p_title,160),left(p_body,500),p_target_path,coalesce(p_metadata,'{}'::jsonb),v_key)
  on conflict(dedupe_key) do nothing;
 end loop;
end;
$function$;
revoke all on function private.emit_lokli_supplier_operational_notification(uuid,text,text,text,uuid,text,text,text,jsonb,text) from public,anon,authenticated;

create or replace function private.notify_lokli_supplier_purchase_order() returns trigger language plpgsql security definer set search_path=''
as $function$
begin
 if tg_op='INSERT' then
  perform private.emit_lokli_supplier_operational_notification(new.supplier_organization_id,'supplier','purchase_order_received','purchase_order',new.id,'New purchase order','PO '||new.po_number||' received from '||coalesce(new.buyer_name_snapshot,'retailer')||'.','/supplier',jsonb_build_object('po_number',new.po_number),'created');
 elsif new.status is distinct from old.status then
  perform private.emit_lokli_supplier_operational_notification(new.buyer_organization_id,'retailer','purchase_order_status_updated','purchase_order',new.id,'Purchase order updated','PO '||new.po_number||' status is now '||replace(new.status,'_',' ')||'.','/retailer/purchasing',jsonb_build_object('po_number',new.po_number,'status',new.status),new.status);
 end if;return new;
end;$function$;
create or replace function private.notify_lokli_supplier_dispatch() returns trigger language plpgsql security definer set search_path=''
as $function$
declare v_po public.purchase_orders%rowtype;
begin
 select * into v_po from public.purchase_orders where id=new.purchase_order_id;
 perform private.emit_lokli_supplier_operational_notification(v_po.buyer_organization_id,'retailer','supplier_dispatch_created','purchase_order_dispatch',new.id,'Supplier dispatched your order','PO '||v_po.po_number||' dispatch '||new.dispatch_number||' is recorded.','/retailer/purchasing',jsonb_build_object('po_number',v_po.po_number,'dispatch_number',new.dispatch_number),'created');
 return new;
end;$function$;
create or replace function private.notify_lokli_supplier_grn() returns trigger language plpgsql security definer set search_path=''
as $function$
declare v_po public.purchase_orders%rowtype;
begin
 select * into v_po from public.purchase_orders where id=new.purchase_order_id;
 perform private.emit_lokli_supplier_operational_notification(v_po.supplier_organization_id,'supplier','retailer_grn_received','goods_receipt',new.id,'Retailer received your goods','GRN '||new.grn_number||' was recorded against PO '||v_po.po_number||'.','/supplier',jsonb_build_object('po_number',v_po.po_number,'grn_number',new.grn_number),'created');
 return new;
end;$function$;
create or replace function private.notify_lokli_supplier_invoice() returns trigger language plpgsql security definer set search_path=''
as $function$
declare v_po public.purchase_orders%rowtype;
begin
 select * into v_po from public.purchase_orders where id=new.purchase_order_id;
 if tg_op='INSERT' then
  perform private.emit_lokli_supplier_operational_notification(v_po.buyer_organization_id,'retailer','supplier_invoice_submitted','supplier_invoice',new.id,'Supplier invoice submitted','Invoice '||new.invoice_number||' submitted for PO '||v_po.po_number||'.','/retailer/purchasing',jsonb_build_object('po_number',v_po.po_number,'invoice_number',new.invoice_number),'submitted');
 elsif new.reconciliation_status is distinct from old.reconciliation_status then
  perform private.emit_lokli_supplier_operational_notification(v_po.supplier_organization_id,'supplier','supplier_invoice_reviewed','supplier_invoice',new.id,'Invoice review updated','Invoice '||new.invoice_number||' review status is '||replace(new.reconciliation_status,'_',' ')||'.','/supplier',jsonb_build_object('po_number',v_po.po_number,'invoice_number',new.invoice_number,'status',new.reconciliation_status),new.reconciliation_status);
 end if;return new;
end;$function$;
create or replace function private.notify_lokli_supplier_return_claim() returns trigger language plpgsql security definer set search_path=''
as $function$
declare v_po public.purchase_orders%rowtype;
begin
 select * into v_po from public.purchase_orders where id=new.purchase_order_id;
 if tg_op='INSERT' then
  perform private.emit_lokli_supplier_operational_notification(new.supplier_organization_id,'supplier','return_claim_received','return_claim',new.id,'New product return claim',new.claim_number||' raised for PO '||v_po.po_number||': '||replace(new.reason,'_',' ')||'.','/supplier',jsonb_build_object('claim_number',new.claim_number,'status',new.status),'submitted');
 elsif new.status is distinct from old.status then
  if new.status='closed' then
   perform private.emit_lokli_supplier_operational_notification(new.supplier_organization_id,'supplier','return_claim_updated','return_claim',new.id,'Return claim closed',new.claim_number||' was closed by the retailer.','/supplier',jsonb_build_object('status',new.status),new.status);
  else
   perform private.emit_lokli_supplier_operational_notification(new.buyer_organization_id,'retailer','return_claim_updated','return_claim',new.id,'Return claim updated',new.claim_number||' status is now '||replace(new.status,'_',' ')||'.','/retailer/purchasing',jsonb_build_object('status',new.status),new.status);
  end if;
 end if;return new;
end;$function$;
create or replace function private.notify_lokli_supplier_quality_check() returns trigger language plpgsql security definer set search_path=''
as $function$
begin
 if new.checked_by_organization_type='supplier' then
  perform private.emit_lokli_supplier_operational_notification(new.buyer_organization_id,'retailer','quality_check_recorded','quality_check',new.id,'Supplier recorded a quality check','A supplier GRN quality inspection was recorded with outcome '||new.outcome||'.','/retailer/purchasing',jsonb_build_object('outcome',new.outcome,'check_type',new.check_type),'recorded');
 else
  perform private.emit_lokli_supplier_operational_notification(new.supplier_organization_id,'supplier','quality_check_recorded','quality_check',new.id,'Retailer recorded a quality check','A retailer GRN quality inspection was recorded with outcome '||new.outcome||'.','/supplier',jsonb_build_object('outcome',new.outcome,'check_type',new.check_type),'recorded');
 end if;return new;
end;$function$;
create or replace function private.notify_lokli_supplier_recall_lot() returns trigger language plpgsql security definer set search_path=''
as $function$
declare v_recall public.supplier_product_recalls%rowtype;
begin
 select * into v_recall from public.supplier_product_recalls where id=new.recall_id;
 if tg_op='INSERT' and new.organization_type='retailer' then
  perform private.emit_lokli_supplier_operational_notification(new.organization_id,'retailer','batch_recall_action_required','supplier_product_recall',new.recall_id,'Supplier batch recall requires action',v_recall.recall_number||' · batch '||v_recall.batch_number||' · '||v_recall.severity||' severity. Review affected stock.','/retailer/inventory',jsonb_build_object('recall_number',v_recall.recall_number,'batch_number',v_recall.batch_number,'lot_id',new.id),'affected');
 elsif tg_op='UPDATE' and new.status is distinct from old.status and new.organization_type='retailer' then
  perform private.emit_lokli_supplier_operational_notification(new.supplier_organization_id,'supplier','batch_recall_response','supplier_product_recall',new.recall_id,'Retailer responded to batch recall',v_recall.recall_number||' affected lot status is now '||replace(new.status,'_',' ')||'.','/supplier',jsonb_build_object('recall_number',v_recall.recall_number,'lot_id',new.id,'status',new.status),new.id::text||':'||new.status);
 end if;return new;
end;$function$;
create or replace function private.notify_lokli_supplier_untracked_dispatch() returns trigger language plpgsql security definer set search_path=''
as $function$
declare v_po public.purchase_orders%rowtype;v_sku text;
begin
 if new.movement_type<>'untracked_dispatch' then return new; end if;
 select * into v_po from public.purchase_orders where id=new.purchase_order_id;
 select sku_code into v_sku from public.product_skus where id=new.sku_id;
 perform private.emit_lokli_supplier_operational_notification(new.supplier_organization_id,'supplier','untracked_dispatch','purchase_order_dispatch_item',new.dispatch_item_id,'Dispatch used untracked stock','PO '||v_po.po_number||' dispatched '||new.quantity||' units of SKU '||coalesce(v_sku,'')||' without a matching warehouse stock balance. Review warehouse records.','/supplier',jsonb_build_object('po_number',v_po.po_number,'sku_id',new.sku_id,'quantity',new.quantity),'untracked');
 return new;
end;$function$;
drop trigger if exists supplier_operational_po_notification on public.purchase_orders;
create trigger supplier_operational_po_notification after insert or update of status on public.purchase_orders for each row execute function private.notify_lokli_supplier_purchase_order();
drop trigger if exists supplier_operational_dispatch_notification on public.purchase_order_dispatches;
create trigger supplier_operational_dispatch_notification after insert on public.purchase_order_dispatches for each row execute function private.notify_lokli_supplier_dispatch();
drop trigger if exists supplier_operational_grn_notification on public.purchase_goods_receipts;
create trigger supplier_operational_grn_notification after insert on public.purchase_goods_receipts for each row execute function private.notify_lokli_supplier_grn();
drop trigger if exists supplier_operational_invoice_notification on public.purchase_supplier_invoices;
create trigger supplier_operational_invoice_notification after insert or update of reconciliation_status on public.purchase_supplier_invoices for each row execute function private.notify_lokli_supplier_invoice();
drop trigger if exists supplier_operational_return_claim_notification on public.supplier_return_claims;
create trigger supplier_operational_return_claim_notification after insert or update of status on public.supplier_return_claims for each row execute function private.notify_lokli_supplier_return_claim();
drop trigger if exists supplier_operational_quality_check_notification on public.supplier_grn_quality_checks;
create trigger supplier_operational_quality_check_notification after insert on public.supplier_grn_quality_checks for each row execute function private.notify_lokli_supplier_quality_check();
drop trigger if exists supplier_operational_recall_lot_notification on public.supplier_product_recall_lots;
create trigger supplier_operational_recall_lot_notification after insert or update of status on public.supplier_product_recall_lots for each row execute function private.notify_lokli_supplier_recall_lot();
drop trigger if exists supplier_operational_untracked_dispatch_notification on public.supplier_warehouse_stock_movements;
create trigger supplier_operational_untracked_dispatch_notification after insert on public.supplier_warehouse_stock_movements for each row execute function private.notify_lokli_supplier_untracked_dispatch();

revoke all on function private.notify_lokli_supplier_purchase_order() from public,anon,authenticated;
revoke all on function private.notify_lokli_supplier_dispatch() from public,anon,authenticated;
revoke all on function private.notify_lokli_supplier_grn() from public,anon,authenticated;
revoke all on function private.notify_lokli_supplier_invoice() from public,anon,authenticated;
revoke all on function private.notify_lokli_supplier_return_claim() from public,anon,authenticated;
revoke all on function private.notify_lokli_supplier_quality_check() from public,anon,authenticated;
revoke all on function private.notify_lokli_supplier_recall_lot() from public,anon,authenticated;
revoke all on function private.notify_lokli_supplier_untracked_dispatch() from public,anon,authenticated;

alter publication supabase_realtime add table public.supplier_operational_notifications;
