create or replace function private.pause_recalled_manufacturer_listing()
returns trigger language plpgsql set search_path=''
as $function$
declare v_org uuid; v_status text;
begin
 select manufacturer_organization_id,status into v_org,v_status from private.manufacturer_product_recalls where id=new.recall_id;
 if v_status in ('issued','in_progress') then
  update public.manufacturer_product_listings mpl set availability_status='paused',updated_at=now()
  where mpl.manufacturer_organization_id=v_org and mpl.product_id=new.product_id and (new.sku_id is null or mpl.sku_id=new.sku_id);
 end if;
 return new;
end;$function$;
drop trigger if exists manufacturer_recall_pause_listing on private.manufacturer_product_recall_items;
create trigger manufacturer_recall_pause_listing after insert on private.manufacturer_product_recall_items
for each row execute function private.pause_recalled_manufacturer_listing();

create or replace function private.pause_manufacturer_listing_on_failed_qc()
returns trigger language plpgsql set search_path=''
as $function$
begin
 if new.result='fail' then
  update public.manufacturer_product_listings set availability_status='paused',updated_at=now()
  where manufacturer_organization_id=new.manufacturer_organization_id and sku_id=new.sku_id;
 end if;
 return new;
end;$function$;
drop trigger if exists manufacturer_failed_qc_pause_listing on private.manufacturer_quality_checks;
create trigger manufacturer_failed_qc_pause_listing after insert or update on private.manufacturer_quality_checks
for each row execute function private.pause_manufacturer_listing_on_failed_qc();
