alter table public.supplier_operational_notifications drop constraint if exists supplier_operational_notifications_event_type_check;
alter table public.supplier_operational_notifications add constraint supplier_operational_notifications_event_type_check check(event_type in ('purchase_order_received','purchase_order_status_updated','supplier_dispatch_created','retailer_grn_received','supplier_invoice_submitted','supplier_invoice_reviewed','return_claim_received','return_claim_updated','quality_check_recorded','batch_recall_action_required','batch_recall_response','batch_recall_status_updated','untracked_dispatch','supplier_payment_received','supplier_payment_reversed','supplier_adjustment_note_issued','supplier_adjustment_note_responded'));
create or replace function private.notify_lokli_supplier_recall_status() returns trigger language plpgsql security definer set search_path=''
as $function$
declare v_lot record;
begin
 if new.status is not distinct from old.status then return new; end if;
 for v_lot in select distinct l.organization_id from public.supplier_product_recall_lots l where l.recall_id=new.id and l.organization_type='retailer'
 loop
  perform private.emit_lokli_supplier_operational_notification(v_lot.organization_id,'retailer','batch_recall_status_updated','supplier_product_recall',new.id,'Batch recall status updated',new.recall_number||' status is now '||replace(new.status,'_',' ')||'. Review affected stock and the recall instructions.','/retailer/inventory',jsonb_build_object('recall_number',new.recall_number,'batch_number',new.batch_number,'status',new.status),new.status);
 end loop;
 return new;
end;$function$;
revoke all on function private.notify_lokli_supplier_recall_status() from public,anon,authenticated;
drop trigger if exists supplier_operational_recall_status_notification on public.supplier_product_recalls;
create trigger supplier_operational_recall_status_notification after update of status on public.supplier_product_recalls for each row execute function private.notify_lokli_supplier_recall_status();
