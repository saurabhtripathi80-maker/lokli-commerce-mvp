create or replace function private.debit_lokli_wallet_pos_payment()
returns trigger language plpgsql security definer set search_path=''
as $$
declare v_customer_id uuid; v_balance bigint; v_sale_number text;
begin
 if new.payment_method<>'wallet' then return new; end if;
 select customer_id,sale_number into v_customer_id,v_sale_number from public.pos_sales where id=new.sale_id and store_id=new.store_id;
 if v_customer_id is null then raise exception 'Wallet payment requires an identified Lokli customer' using errcode='22023'; end if;
 select balance_paise into v_balance from public.wallet_accounts where user_id=v_customer_id for update;
 if not found then raise exception 'Customer Lokli wallet is not available' using errcode='P0002'; end if;
 if new.amount_paise<=0 or v_balance<new.amount_paise then raise exception 'Insufficient Lokli wallet balance' using errcode='23514'; end if;
 update public.wallet_accounts set balance_paise=balance_paise-new.amount_paise,updated_at=now() where user_id=v_customer_id;
 insert into public.wallet_transactions(user_id,transaction_type,amount_paise,source_type,source_id,description,idempotency_key)
 values(v_customer_id,'redemption_debit',new.amount_paise,'loyalty_redemption',new.id,'Wallet redemption on POS sale '||coalesce(v_sale_number,new.sale_id::text),'pos-payment:'||new.id::text)
 on conflict(idempotency_key) do nothing;
 return new;
end; $$;
revoke all on function private.debit_lokli_wallet_pos_payment() from public,anon,authenticated;
drop trigger if exists lokli_debit_wallet_pos_payment on public.pos_payments;
create trigger lokli_debit_wallet_pos_payment before insert on public.pos_payments for each row execute function private.debit_lokli_wallet_pos_payment();
