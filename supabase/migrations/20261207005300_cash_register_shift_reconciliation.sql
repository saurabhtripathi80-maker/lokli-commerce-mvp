-- Cash register shifts and daily drawer reconciliation.
create table if not exists public.cash_register_shifts (
 id uuid primary key default gen_random_uuid(),
 store_id uuid not null references public.stores(id) on delete restrict,
 organization_id uuid not null references public.organizations(id) on delete restrict,
 cashier_id uuid not null references auth.users(id) on delete restrict,
 request_id uuid not null,
 opening_cash_paise bigint not null check(opening_cash_paise>=0),
 opened_at timestamptz not null default now(),
 status text not null default 'open' check(status in ('open','closed')),
 closing_cash_paise bigint,expected_cash_paise bigint,variance_paise bigint,
 cash_sales_paise bigint,khata_cash_paise bigint,cash_refunds_paise bigint,paid_in_paise bigint,paid_out_paise bigint,
 closed_at timestamptz,close_note text,close_request_id uuid,created_at timestamptz not null default now(),
 constraint cash_register_close_fields_check check(
  (status='open' and closed_at is null and closing_cash_paise is null and expected_cash_paise is null and variance_paise is null)
  or (status='closed' and closed_at is not null and closing_cash_paise is not null and expected_cash_paise is not null and variance_paise is not null)
 ),
 unique(store_id,cashier_id,request_id)
);
create unique index if not exists cash_register_one_open_shift_per_cashier on public.cash_register_shifts(store_id,cashier_id) where status='open';
create index if not exists cash_register_shifts_store_opened_idx on public.cash_register_shifts(store_id,opened_at desc);
create table if not exists public.cash_register_movements(
 id uuid primary key default gen_random_uuid(),
 shift_id uuid not null references public.cash_register_shifts(id) on delete restrict,
 store_id uuid not null references public.stores(id) on delete restrict,
 direction text not null check(direction in ('paid_in','paid_out')),
 amount_paise bigint not null check(amount_paise>0),
 reason text not null check(length(btrim(reason)) between 3 and 240),
 request_id uuid not null,recorded_by uuid not null references auth.users(id) on delete restrict,
 created_at timestamptz not null default now(),unique(shift_id,request_id)
);
create index if not exists cash_register_movements_shift_idx on public.cash_register_movements(shift_id,created_at);
alter table public.cash_register_shifts enable row level security;
alter table public.cash_register_movements enable row level security;
revoke all on public.cash_register_shifts,public.cash_register_movements from anon,authenticated;
grant select on public.cash_register_shifts,public.cash_register_movements to authenticated;
drop policy if exists cash_register_shifts_read_own on public.cash_register_shifts;
create policy cash_register_shifts_read_own on public.cash_register_shifts for select to authenticated using(cashier_id=(select auth.uid()));
drop policy if exists cash_register_movements_read_own on public.cash_register_movements;
create policy cash_register_movements_read_own on public.cash_register_movements for select to authenticated using(recorded_by=(select auth.uid()));

create or replace function public.get_lokli_cash_register(p_store_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_uid uuid:=(select auth.uid());v_shift public.cash_register_shifts%rowtype;
 v_sales bigint:=0;v_khata bigint:=0;v_refunds bigint:=0;v_in bigint:=0;v_out bigint:=0;v_expected bigint:=0;
begin
 if v_uid is null or not private.has_store_permission(p_store_id,'pos.sell') then raise exception 'Cash register access denied'; end if;
 select * into v_shift from public.cash_register_shifts where store_id=p_store_id and cashier_id=v_uid and status='open' order by opened_at desc limit 1;
 if not found then return jsonb_build_object('shift',null,'cash_sales_paise',0,'khata_cash_paise',0,'cash_refunds_paise',0,'paid_in_paise',0,'paid_out_paise',0,'expected_cash_paise',0); end if;
 select coalesce(sum(amount_paise),0) into v_sales from public.pos_payments where store_id=p_store_id and received_by=v_uid and payment_method='cash' and created_at>=v_shift.opened_at;
 select coalesce(sum(amount_paise),0) into v_khata from public.khata_transactions where store_id=p_store_id and created_by=v_uid and transaction_type='repayment' and payment_method='cash' and created_at>=v_shift.opened_at;
 select coalesce(sum(amount_paise),0) into v_refunds from public.pos_payment_refunds where store_id=p_store_id and recorded_by=v_uid and refund_method='cash' and created_at>=v_shift.opened_at;
 select coalesce(sum(amount_paise) filter(where direction='paid_in'),0),coalesce(sum(amount_paise) filter(where direction='paid_out'),0) into v_in,v_out from public.cash_register_movements where shift_id=v_shift.id;
 v_expected:=v_shift.opening_cash_paise+v_sales+v_khata-v_refunds+v_in-v_out;
 return jsonb_build_object('shift',to_jsonb(v_shift),'cash_sales_paise',v_sales,'khata_cash_paise',v_khata,'cash_refunds_paise',v_refunds,'paid_in_paise',v_in,'paid_out_paise',v_out,'expected_cash_paise',v_expected);
end;$$;

create or replace function public.start_lokli_cash_register(p_store_id uuid,p_opening_cash_paise bigint,p_request_id uuid,p_note text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=(select auth.uid());v_org uuid;v_shift public.cash_register_shifts%rowtype;
begin
 if v_uid is null or not private.has_store_permission(p_store_id,'pos.sell') then raise exception 'Cash register access denied'; end if;
 if p_opening_cash_paise is null or p_opening_cash_paise<0 or p_opening_cash_paise>100000000000 then raise exception 'Opening cash amount is invalid'; end if;
 if p_request_id is null then raise exception 'Request ID is required'; end if;
 select organization_id into v_org from public.stores where id=p_store_id and status='active';
 if v_org is null then raise exception 'Active store not found'; end if;
 select * into v_shift from public.cash_register_shifts where store_id=p_store_id and cashier_id=v_uid and request_id=p_request_id;
 if found then return jsonb_build_object('shift',to_jsonb(v_shift),'replayed',true); end if;
 insert into public.cash_register_shifts(store_id,organization_id,cashier_id,request_id,opening_cash_paise) values(p_store_id,v_org,v_uid,p_request_id,p_opening_cash_paise) returning * into v_shift;
 return jsonb_build_object('shift',to_jsonb(v_shift),'replayed',false);
exception when unique_violation then raise exception 'You already have an open cash shift for this store. Close it before starting another.';
end;$$;

create or replace function public.record_lokli_cash_register_movement(p_shift_id uuid,p_direction text,p_amount_paise bigint,p_reason text,p_request_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=(select auth.uid());v_shift public.cash_register_shifts%rowtype;v_row public.cash_register_movements%rowtype;
begin
 if v_uid is null then raise exception 'Authentication required'; end if;
 select * into v_shift from public.cash_register_shifts where id=p_shift_id for update;
 if not found or v_shift.cashier_id<>v_uid or v_shift.status<>'open' then raise exception 'Open shift not found for this cashier'; end if;
 if not private.has_store_permission(v_shift.store_id,'pos.sell') then raise exception 'Cash register permission denied'; end if;
 if p_direction not in ('paid_in','paid_out') or p_amount_paise is null or p_amount_paise<=0 or p_amount_paise>100000000000 then raise exception 'Cash movement is invalid'; end if;
 if p_reason is null or length(btrim(p_reason))<3 or length(p_reason)>240 or p_request_id is null then raise exception 'A reason and request ID are required'; end if;
 select * into v_row from public.cash_register_movements where shift_id=p_shift_id and request_id=p_request_id;
 if found then return to_jsonb(v_row); end if;
 insert into public.cash_register_movements(shift_id,store_id,direction,amount_paise,reason,request_id,recorded_by) values(p_shift_id,v_shift.store_id,p_direction,p_amount_paise,btrim(p_reason),p_request_id,v_uid) returning * into v_row;
 return to_jsonb(v_row);
end;$$;

create or replace function public.close_lokli_cash_register(p_shift_id uuid,p_counted_cash_paise bigint,p_close_note text default null,p_request_id uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=(select auth.uid());v_shift public.cash_register_shifts%rowtype;
 v_sales bigint:=0;v_khata bigint:=0;v_refunds bigint:=0;v_in bigint:=0;v_out bigint:=0;v_expected bigint:=0;v_variance bigint:=0;
begin
 if v_uid is null then raise exception 'Authentication required'; end if;
 select * into v_shift from public.cash_register_shifts where id=p_shift_id for update;
 if not found or v_shift.cashier_id<>v_uid then raise exception 'Shift not found for this cashier'; end if;
 if v_shift.status='closed' then if p_request_id is not null and v_shift.close_request_id=p_request_id then return to_jsonb(v_shift); end if; raise exception 'This shift is already closed'; end if;
 if not private.has_store_permission(v_shift.store_id,'pos.sell') then raise exception 'Cash register permission denied'; end if;
 if p_counted_cash_paise is null or p_counted_cash_paise<0 or p_request_id is null then raise exception 'Counted cash and request ID are required'; end if;
 select coalesce(sum(amount_paise),0) into v_sales from public.pos_payments where store_id=v_shift.store_id and received_by=v_uid and payment_method='cash' and created_at>=v_shift.opened_at and created_at<=now();
 select coalesce(sum(amount_paise),0) into v_khata from public.khata_transactions where store_id=v_shift.store_id and created_by=v_uid and transaction_type='repayment' and payment_method='cash' and created_at>=v_shift.opened_at and created_at<=now();
 select coalesce(sum(amount_paise),0) into v_refunds from public.pos_payment_refunds where store_id=v_shift.store_id and recorded_by=v_uid and refund_method='cash' and created_at>=v_shift.opened_at and created_at<=now();
 select coalesce(sum(amount_paise) filter(where direction='paid_in'),0),coalesce(sum(amount_paise) filter(where direction='paid_out'),0) into v_in,v_out from public.cash_register_movements where shift_id=v_shift.id;
 v_expected:=v_shift.opening_cash_paise+v_sales+v_khata-v_refunds+v_in-v_out;v_variance:=p_counted_cash_paise-v_expected;
 if v_variance<>0 and (p_close_note is null or length(btrim(p_close_note))<3) then raise exception 'Explain the cash difference before closing the shift'; end if;
 update public.cash_register_shifts set status='closed',closing_cash_paise=p_counted_cash_paise,expected_cash_paise=v_expected,variance_paise=v_variance,
  cash_sales_paise=v_sales,khata_cash_paise=v_khata,cash_refunds_paise=v_refunds,paid_in_paise=v_in,paid_out_paise=v_out,
  closed_at=now(),close_note=nullif(btrim(p_close_note),''),close_request_id=p_request_id where id=v_shift.id returning * into v_shift;
 return jsonb_build_object('shift',to_jsonb(v_shift),'cash_sales_paise',v_sales,'khata_cash_paise',v_khata,'cash_refunds_paise',v_refunds,'paid_in_paise',v_in,'paid_out_paise',v_out,'expected_cash_paise',v_expected);
end;$$;
revoke all on function public.get_lokli_cash_register(uuid) from public,anon;
revoke all on function public.start_lokli_cash_register(uuid,bigint,uuid,text) from public,anon;
revoke all on function public.record_lokli_cash_register_movement(uuid,text,bigint,text,uuid) from public,anon;
revoke all on function public.close_lokli_cash_register(uuid,bigint,text,uuid) from public,anon;
grant execute on function public.get_lokli_cash_register(uuid) to authenticated;
grant execute on function public.start_lokli_cash_register(uuid,bigint,uuid,text) to authenticated;
grant execute on function public.record_lokli_cash_register_movement(uuid,text,bigint,text,uuid) to authenticated;
grant execute on function public.close_lokli_cash_register(uuid,bigint,text,uuid) to authenticated;