alter table public.pos_sales
  add column if not exists customer_id uuid references public.profiles(id) on delete set null;
create index if not exists pos_sales_store_customer_date_idx on public.pos_sales(store_id,customer_id,created_at desc)
  where customer_id is not null;

do $$
declare
  v_def text;
  v_old text := 'CREATE OR REPLACE FUNCTION public.create_lokli_pos_sale(p_store_id uuid, p_request_id uuid, p_items jsonb, p_payments jsonb, p_customer_note text DEFAULT NULL::text)';
  v_new text := 'CREATE OR REPLACE FUNCTION public.create_lokli_pos_sale(p_store_id uuid, p_request_id uuid, p_items jsonb, p_payments jsonb, p_customer_note text DEFAULT NULL::text, p_customer_id uuid DEFAULT NULL::uuid, p_credit_due_date date DEFAULT NULL::date)';
  v_old_payment text := '  if v_grand_total = 0 then
    if v_payment_total <> 0 then
      raise exception ''A zero-total bill cannot have payment entries'' using errcode = ''22023'';
    end if;
  elsif v_payment_count = 0 or v_payment_total <> v_grand_total then
    raise exception ''Payment total must exactly match the bill total; use split payments if needed'' using errcode = ''23514'';
  end if;';
  v_new_payment text := '  if v_grand_total = 0 and v_payment_total <> 0 then
    raise exception ''A zero-total bill cannot have payment entries'' using errcode = ''22023'';
  end if;
  if v_payment_total > v_grand_total then
    raise exception ''Received payment cannot exceed the bill total'' using errcode = ''23514'';
  end if;
  v_credit_amount := v_grand_total - v_payment_total;
  if p_customer_id is not null and not exists (
    select 1 from public.profiles p where p.id = p_customer_id and p.role = ''customer'' and p.account_status = ''active''
  ) then
    raise exception ''Active Lokli customer not found'' using errcode = ''P0002'';
  end if;
  if v_credit_amount > 0 then
    if p_customer_id is null then raise exception ''Select a customer before creating a credit bill'' using errcode = ''22023''; end if;
    if p_credit_due_date is null or p_credit_due_date < (pg_catalog.now() at time zone ''Asia/Kolkata'')::date then
      raise exception ''A valid Khata due date is required'' using errcode = ''22023'';
    end if;
  end if;';
  v_old_insert text := '    grand_total_paise, customer_note
  ) values (
    p_store_id, v_org_id, v_user_id, p_request_id, v_fingerprint,
    v_sale_number, v_subtotal, v_discount_total, v_tax_total,
    v_grand_total, nullif(btrim(p_customer_note), '''')
  ) returning id into v_sale_id;';
  v_new_insert text := '    grand_total_paise, customer_note, customer_id
  ) values (
    p_store_id, v_org_id, v_user_id, p_request_id, v_fingerprint,
    v_sale_number, v_subtotal, v_discount_total, v_tax_total,
    v_grand_total, nullif(btrim(p_customer_note), ''''), p_customer_id
  ) returning id into v_sale_id;';
  v_anchor text := '  return pg_catalog.jsonb_build_object(
    ''sale_id'', v_sale_id,';
  v_credit_code text := '  if v_credit_amount > 0 then
    insert into public.khata_accounts(store_id,organization_id,customer_id,created_by,updated_by)
    values(p_store_id,v_org_id,p_customer_id,v_user_id,v_user_id)
    on conflict(store_id,customer_id) do nothing;
    select * into v_credit_account from public.khata_accounts
      where store_id=p_store_id and customer_id=p_customer_id for update;
    if v_credit_account.status <> ''active'' then raise exception ''Customer Khata account is not active'' using errcode = ''23514''; end if;
    select coalesce(sum(t.amount_paise-coalesce(a.allocated,0)),0)::bigint into v_credit_outstanding
    from public.khata_transactions t
    left join lateral (select sum(x.amount_paise)::bigint as allocated from public.khata_repayment_allocations x where x.credit_transaction_id=t.id) a on true
    where t.store_id=p_store_id and t.customer_id=p_customer_id and t.transaction_type in (''credit_sale'',''opening_balance'');
    if v_credit_account.credit_limit_paise > 0 and v_credit_outstanding + v_credit_amount > v_credit_account.credit_limit_paise then
      raise exception ''This credit bill exceeds the customer Khata limit'' using errcode = ''23514'';
    end if;
    insert into public.khata_transactions(store_id,organization_id,customer_id,transaction_type,amount_paise,due_date,reference_number,note,request_id,created_by)
    values(p_store_id,v_org_id,p_customer_id,''credit_sale'',v_credit_amount,p_credit_due_date,v_sale_number,''POS credit bill ''||v_sale_number,p_request_id,v_user_id);
  end if;
';
begin
  select pg_get_functiondef('public.create_lokli_pos_sale(uuid,uuid,jsonb,jsonb,text)'::regprocedure) into v_def;
  if position(v_old in v_def)=0 then raise exception 'POS function signature changed; aborting safely'; end if;
  if position(v_old_payment in v_def)=0 then raise exception 'POS payment validation block changed; aborting safely'; end if;
  if position(v_old_insert in v_def)=0 then raise exception 'POS sale insert block changed; aborting safely'; end if;
  if position(v_anchor in v_def)=0 then raise exception 'POS function return anchor missing; aborting safely'; end if;

  v_def := replace(v_def,v_old,v_new);
  v_def := replace(v_def,'  v_reference text;','  v_reference text;
  v_credit_amount bigint := 0;
  v_credit_account public.khata_accounts%rowtype;
  v_credit_outstanding bigint := 0;');
  v_def := replace(v_def,
    'v_fingerprint := pg_catalog.md5(p_items::text || ''|'' || p_payments::text || ''|'' || coalesce(p_customer_note, ''''));',
    'v_fingerprint := pg_catalog.md5(p_items::text || ''|'' || p_payments::text || ''|'' || coalesce(p_customer_note, '''') || ''|'' || coalesce(p_customer_id::text, '''') || ''|'' || coalesce(p_credit_due_date::text, ''''));');
  v_def := replace(v_def,v_old_payment,v_new_payment);
  v_def := replace(v_def,v_old_insert,v_new_insert);
  v_def := replace(v_def,v_anchor,v_credit_code||v_anchor);
  execute 'drop function public.create_lokli_pos_sale(uuid,uuid,jsonb,jsonb,text)';
  execute v_def;
end;
$$;

revoke all on function public.create_lokli_pos_sale(uuid,uuid,jsonb,jsonb,text,uuid,date) from public,anon;
grant execute on function public.create_lokli_pos_sale(uuid,uuid,jsonb,jsonb,text,uuid,date) to authenticated;

create or replace function public.set_lokli_pos_online_order_customer()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
 if new.source_store_order_id is not null then
  select so.customer_id into new.customer_id from public.store_orders so
  where so.id=new.source_store_order_id and so.store_id=new.store_id;
 end if;
 return new;
end;
$$;
drop trigger if exists pos_sales_set_online_order_customer on public.pos_sales;
create trigger pos_sales_set_online_order_customer before insert on public.pos_sales
for each row execute function public.set_lokli_pos_online_order_customer();
revoke all on function public.set_lokli_pos_online_order_customer() from public,anon,authenticated;