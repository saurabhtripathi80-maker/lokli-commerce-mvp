begin;
create table if not exists public.store_report_schedules(
 store_id uuid primary key references public.stores(id) on delete cascade,
 enabled boolean not null default false,
 frequency text not null default 'monthly' check(frequency='monthly'),
 timezone text not null default 'Asia/Kolkata' check(timezone='Asia/Kolkata'),
 created_by uuid not null references auth.users(id) on delete restrict,
 updated_by uuid not null references auth.users(id) on delete restrict,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now()
);
create table if not exists public.store_monthly_report_packs(
 id uuid primary key default gen_random_uuid(),store_id uuid not null references public.stores(id) on delete restrict,
 period_start date not null,period_end date not null,timezone text not null default 'Asia/Kolkata' check(timezone='Asia/Kolkata'),
 generated_at timestamptz not null default now(),generated_by text not null default 'system',
 summary jsonb not null,cash_reconciliation jsonb not null,included_reports jsonb not null default '[]'::jsonb,
 unique(store_id,period_start),check(period_end>=period_start),check(extract(day from period_start)=1)
);
create index if not exists store_monthly_report_packs_store_period_idx on public.store_monthly_report_packs(store_id,period_start desc);
alter table public.store_report_schedules enable row level security;
alter table public.store_monthly_report_packs enable row level security;
revoke all on public.store_report_schedules,public.store_monthly_report_packs from anon,authenticated;
grant select on public.store_report_schedules,public.store_monthly_report_packs to authenticated;
drop policy if exists store_report_schedules_read on public.store_report_schedules;
create policy store_report_schedules_read on public.store_report_schedules for select to authenticated using(private.has_store_permission(store_id,'reports.read'));
drop policy if exists store_monthly_report_packs_read on public.store_monthly_report_packs;
create policy store_monthly_report_packs_read on public.store_monthly_report_packs for select to authenticated using(private.has_store_permission(store_id,'reports.read'));

create or replace function public.set_lokli_monthly_report_schedule(p_store_id uuid,p_enabled boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=(select auth.uid());v_row public.store_report_schedules%rowtype;
begin
 if v_uid is null then raise exception 'Authentication required'; end if;
 if not private.has_store_permission(p_store_id,'store.settings.manage') then raise exception 'Store settings permission required to change report schedule'; end if;
 insert into public.store_report_schedules(store_id,enabled,created_by,updated_by) values(p_store_id,p_enabled,v_uid,v_uid)
 on conflict(store_id) do update set enabled=excluded.enabled,updated_by=v_uid,updated_at=now() returning * into v_row;
 return jsonb_build_object('store_id',v_row.store_id,'enabled',v_row.enabled,'frequency',v_row.frequency,'timezone',v_row.timezone,'updated_at',v_row.updated_at);
end;$$;
revoke all on function public.set_lokli_monthly_report_schedule(uuid,boolean) from public,anon;
grant execute on function public.set_lokli_monthly_report_schedule(uuid,boolean) to authenticated;

create or replace function public.get_lokli_monthly_report_schedule(p_store_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_row public.store_report_schedules%rowtype;
begin
 if auth.uid() is null or not private.has_store_permission(p_store_id,'reports.read') then raise exception 'Reports permission required'; end if;
 select * into v_row from public.store_report_schedules where store_id=p_store_id;
 return jsonb_build_object('enabled',coalesce(v_row.enabled,false),'frequency','monthly','timezone','Asia/Kolkata',
  'last_generated_period',(select max(period_start) from public.store_monthly_report_packs where store_id=p_store_id));
end;$$;
revoke all on function public.get_lokli_monthly_report_schedule(uuid) from public,anon;
grant execute on function public.get_lokli_monthly_report_schedule(uuid) to authenticated;

create or replace function public.list_lokli_monthly_report_packs(p_store_id uuid,p_limit integer default 12)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_rows jsonb;
begin
 if auth.uid() is null or not private.has_store_permission(p_store_id,'reports.read') then raise exception 'Reports permission required'; end if;
 if p_limit<1 or p_limit>24 then raise exception 'Report history limit must be 1 to 24'; end if;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.period_start desc),'[]'::jsonb) into v_rows from(
  select id,period_start,period_end,generated_at,generated_by,summary->'sales' as sales,
   summary->'supplier_invoices' as supplier_invoices,cash_reconciliation->'summary' as cash_summary
  from public.store_monthly_report_packs where store_id=p_store_id order by period_start desc limit p_limit)x;
 return v_rows;
end;$$;
revoke all on function public.list_lokli_monthly_report_packs(uuid,integer) from public,anon;
grant execute on function public.list_lokli_monthly_report_packs(uuid,integer) to authenticated;

create or replace function public.get_lokli_monthly_report_pack(p_store_id uuid,p_pack_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_pack public.store_monthly_report_packs%rowtype;
begin
 if auth.uid() is null or not private.has_store_permission(p_store_id,'reports.read') then raise exception 'Reports permission required'; end if;
 select * into v_pack from public.store_monthly_report_packs where id=p_pack_id and store_id=p_store_id;
 if not found then raise exception 'Monthly report pack not found'; end if;
 return jsonb_build_object('id',v_pack.id,'store_id',v_pack.store_id,'period_start',v_pack.period_start,'period_end',v_pack.period_end,
  'timezone',v_pack.timezone,'generated_at',v_pack.generated_at,'generated_by',v_pack.generated_by,
  'summary',v_pack.summary,'cash_reconciliation',v_pack.cash_reconciliation,'included_reports',v_pack.included_reports);
end;$$;
revoke all on function public.get_lokli_monthly_report_pack(uuid,uuid) from public,anon;
grant execute on function public.get_lokli_monthly_report_pack(uuid,uuid) to authenticated;

create or replace function private.generate_lokli_monthly_store_report_packs()
returns integer language plpgsql security definer set search_path='' as $$
declare v_schedule record;v_start date;v_end date;v_count integer:=0;v_summary jsonb;v_cash jsonb;
begin
 v_start:=date_trunc('month',(now() at time zone 'Asia/Kolkata')-interval '1 month')::date;
 v_end:=(date_trunc('month',now() at time zone 'Asia/Kolkata')::date-1);
 for v_schedule in select s.store_id from public.store_report_schedules s join public.stores st on st.id=s.store_id
  where s.enabled=true and st.status='active' order by s.store_id
 loop
  if exists(select 1 from public.store_monthly_report_packs p where p.store_id=v_schedule.store_id and p.period_start=v_start) then continue; end if;
  v_summary:=public.get_lokli_store_reports(v_schedule.store_id,v_start,v_end);
  v_cash:=public.get_lokli_cash_register_reconciliation(v_schedule.store_id,v_start,v_end);
  insert into public.store_monthly_report_packs(store_id,period_start,period_end,summary,cash_reconciliation,included_reports)
  values(v_schedule.store_id,v_start,v_end,v_summary,v_cash,
   jsonb_build_array('sales_and_billing','payment_collections','refunds','inventory_snapshot','purchases_and_supplier_payables','gst_management_summary','khata_outstanding','cashier_shift_reconciliation'))
  on conflict(store_id,period_start) do nothing;
  if found then v_count:=v_count+1; end if;
 end loop;
 return v_count;
end;$$;
revoke all on function private.generate_lokli_monthly_store_report_packs() from public,anon,authenticated;
do $$ begin
 if not exists(select 1 from cron.job where jobname='lokli-monthly-store-report-packs') then
  perform cron.schedule('lokli-monthly-store-report-packs','30 21 1 * *','select private.generate_lokli_monthly_store_report_packs();');
 end if;
end $$;
commit;