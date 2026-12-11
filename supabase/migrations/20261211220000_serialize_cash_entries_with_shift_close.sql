-- Serialize cash ledger inserts against cashier shift close.
-- A cash insert holds FOR SHARE on its open shift until commit. Shift close
-- already holds FOR UPDATE, so one side must finish before the other proceeds.

create or replace function private.require_open_cash_register_for_cash()
returns trigger
language plpgsql
security definer
set search_path=''
as $$
declare
 v_actor uuid := (select auth.uid());
 v_store uuid;
 v_recorded_by uuid;
 v_is_cash boolean := false;
 v_shift_id uuid;
begin
 if tg_table_name='pos_payments' then
  v_store:=new.store_id;
  v_recorded_by:=new.received_by;
  v_is_cash:=new.payment_method='cash';
 elsif tg_table_name='khata_transactions' then
  v_store:=new.store_id;
  v_recorded_by:=new.created_by;
  v_is_cash:=new.transaction_type='repayment' and new.payment_method='cash';
 elsif tg_table_name='pos_payment_refunds' then
  v_store:=new.store_id;
  v_recorded_by:=new.recorded_by;
  v_is_cash:=new.refund_method='cash';
 else
  raise exception 'Unsupported cash ledger source';
 end if;

 if not v_is_cash then
  return new;
 end if;
 if v_actor is null or v_recorded_by is distinct from v_actor then
  raise exception 'Cash ledger actor must match the signed-in cashier';
 end if;

 -- FOR SHARE conflicts with the FOR UPDATE lock acquired by close_lokli_cash_register.
 -- If the cash insert wins, close waits and its subsequent totals include the entry.
 -- If close wins, this query resumes after close commits and finds no open shift.
 select s.id into v_shift_id
 from public.cash_register_shifts s
 where s.store_id=v_store
   and s.cashier_id=v_actor
   and s.status='open'
 for share;

 if v_shift_id is null then
  raise exception 'Open your Cash Register shift before recording a cash payment or refund';
 end if;
 return new;
end;
$$;

revoke all on function private.require_open_cash_register_for_cash() from public,anon,authenticated;

drop trigger if exists require_open_cash_shift_pos_payments on public.pos_payments;
create trigger require_open_cash_shift_pos_payments
before insert on public.pos_payments
for each row execute function private.require_open_cash_register_for_cash();

drop trigger if exists require_open_cash_shift_khata_transactions on public.khata_transactions;
create trigger require_open_cash_shift_khata_transactions
before insert on public.khata_transactions
for each row execute function private.require_open_cash_register_for_cash();

drop trigger if exists require_open_cash_shift_payment_refunds on public.pos_payment_refunds;
create trigger require_open_cash_shift_payment_refunds
before insert on public.pos_payment_refunds
for each row execute function private.require_open_cash_register_for_cash();
