create table if not exists public.inventory_expiry_alerts (
 id uuid primary key default gen_random_uuid(),
 store_id uuid not null references public.stores(id) on delete restrict,
 batch_id uuid not null references public.inventory_batches(id) on delete restrict,
 sku_id uuid not null references public.product_skus(id) on delete restrict,
 alert_code text not null check(alert_code in ('expires_30_days','expires_15_days','expires_7_days','expired')),
 alert_date date not null,
 expires_on date not null,
 batch_number text not null,
 remaining_quantity numeric(14,3) not null check(remaining_quantity>0),
 created_at timestamptz not null default now(),
 unique(batch_id,alert_code,alert_date)
);
create index if not exists inventory_expiry_alerts_store_date_idx on public.inventory_expiry_alerts(store_id,alert_date desc,created_at desc);
alter table public.inventory_expiry_alerts enable row level security;
revoke all on public.inventory_expiry_alerts from anon,authenticated;
grant select on public.inventory_expiry_alerts to authenticated;
drop policy if exists inventory_expiry_alerts_read_by_permission on public.inventory_expiry_alerts;
create policy inventory_expiry_alerts_read_by_permission on public.inventory_expiry_alerts
 for select to authenticated using(private.has_store_permission(store_id,'inventory.read'));

create or replace function private.generate_lokli_inventory_expiry_alerts()
returns integer language plpgsql security definer set search_path=''
as $function$
declare v_today date:=((now() at time zone 'Asia/Kolkata')::date); v_inserted integer:=0;
begin
 insert into public.inventory_expiry_alerts(store_id,batch_id,sku_id,alert_code,alert_date,expires_on,batch_number,remaining_quantity)
 select b.store_id,b.id,b.sku_id,
  case when b.expires_on<=v_today then 'expired'
   when b.expires_on=v_today+7 then 'expires_7_days'
   when b.expires_on=v_today+15 then 'expires_15_days'
   else 'expires_30_days' end,
  v_today,b.expires_on,b.batch_number,b.remaining_quantity
 from public.inventory_batches b
 where b.remaining_quantity>0 and b.expires_on is not null
 and (b.expires_on<=v_today or b.expires_on in (v_today+7,v_today+15,v_today+30))
 on conflict(batch_id,alert_code,alert_date) do nothing;
 get diagnostics v_inserted=row_count;
 return v_inserted;
end;
$function$;
revoke all on function private.generate_lokli_inventory_expiry_alerts() from public,anon,authenticated;
select cron.unschedule(jobid) from cron.job where jobname='lokli-inventory-expiry-alerts';
select cron.schedule('lokli-inventory-expiry-alerts','30 2 * * *','select private.generate_lokli_inventory_expiry_alerts();');
select private.generate_lokli_inventory_expiry_alerts();
