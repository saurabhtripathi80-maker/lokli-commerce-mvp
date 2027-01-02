create or replace function public.get_lokli_khata_customers(p_store_id uuid)
returns table (
 customer_id uuid,customer_name text,customer_phone text,outstanding_paise bigint,credit_limit_paise bigint,
 due_today_paise bigint,overdue_paise bigint,last_transaction_at timestamptz,next_due_date date,account_status text
)
language plpgsql stable security definer set search_path=''
as $$
declare v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
 if auth.uid() is null or not private.has_store_permission(p_store_id,'khata.manage') then raise exception 'Khata permission required for this store'; end if;
 return query
 with credits as (
  select t.id,t.customer_id,t.amount_paise,t.due_date,t.created_at,greatest(t.amount_paise-coalesce(a.allocated,0),0)::bigint as remaining
  from public.khata_transactions t
  left join lateral (select sum(x.amount_paise)::bigint as allocated from public.khata_repayment_allocations x where x.credit_transaction_id=t.id) a on true
  where t.store_id=p_store_id and t.transaction_type in ('credit_sale','opening_balance')
 ), totals as (
  select c.customer_id,coalesce(sum(c.remaining),0)::bigint as outstanding,
   coalesce(sum(c.remaining) filter(where c.due_date=v_today),0)::bigint as due_today,
   coalesce(sum(c.remaining) filter(where c.due_date<v_today),0)::bigint as overdue,
   min(c.due_date) filter(where c.remaining>0) as next_due
  from credits c group by c.customer_id
 ), latest as (
  select t.customer_id,max(t.created_at) as last_at from public.khata_transactions t where t.store_id=p_store_id group by t.customer_id
 )
 select p.id,coalesce(nullif(btrim(p.full_name),''),'Lokli customer'),p.phone,
  t.outstanding,coalesce(a.credit_limit_paise,0),t.due_today,t.overdue,l.last_at,t.next_due,coalesce(a.status,'active')
 from totals t join public.profiles p on p.id=t.customer_id and p.role='customer' and p.account_status='active'
 left join public.khata_accounts a on a.store_id=p_store_id and a.customer_id=t.customer_id
 left join latest l on l.customer_id=t.customer_id
 order by t.overdue desc,t.next_due asc nulls last,t.outstanding desc;
end;
$$;
create or replace function public.record_lokli_khata_credit(
 p_store_id uuid,p_customer_id uuid,p_amount_paise bigint,p_due_date date,
 p_reference_number text,p_note text,p_request_id uuid,p_opening_balance boolean default false
)
returns uuid language plpgsql security definer set search_path=''
as $$
declare v_org_id uuid;v_account public.khata_accounts%rowtype;v_outstanding bigint;v_id uuid;v_type text;v_existing public.khata_transactions%rowtype;v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
 if auth.uid() is null or not private.has_store_permission(p_store_id,'khata.manage') then raise exception 'Khata permission required'; end if;
 if p_amount_paise is null or p_amount_paise<=0 or p_due_date is null or p_request_id is null then raise exception 'Valid amount, due date and request id are required'; end if;
 if not p_opening_balance and p_due_date<v_today then raise exception 'A new credit due date cannot be in the past'; end if;
 if p_reference_number is null or length(btrim(p_reference_number))=0 or length(btrim(p_reference_number))>60 then raise exception 'Enter a reference such as manual bill number'; end if;
 if p_note is not null and length(p_note)>500 then raise exception 'Note must be 500 characters or fewer'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_store_id::text||':'||p_customer_id::text,0));
 select * into v_existing from public.khata_transactions where store_id=p_store_id and request_id=p_request_id;
 v_type:=case when p_opening_balance then 'opening_balance' else 'credit_sale' end;
 if found then
  if v_existing.customer_id<>p_customer_id or v_existing.transaction_type<>v_type or v_existing.amount_paise<>p_amount_paise or v_existing.due_date<>p_due_date or v_existing.reference_number<>btrim(p_reference_number) then raise exception 'Request id has already been used for a different Khata entry'; end if;
  return v_existing.id;
 end if;
 select s.organization_id into v_org_id from public.stores s where s.id=p_store_id and s.status='active';
 if v_org_id is null then raise exception 'Active store not found'; end if;
 if not exists(select 1 from public.profiles p where p.id=p_customer_id and p.role='customer' and p.account_status='active') then raise exception 'Active Lokli customer not found'; end if;
 insert into public.khata_accounts(store_id,organization_id,customer_id,created_by,updated_by) values(p_store_id,v_org_id,p_customer_id,auth.uid(),auth.uid()) on conflict(store_id,customer_id) do nothing;
 select * into v_account from public.khata_accounts where store_id=p_store_id and customer_id=p_customer_id for update;
 if v_account.status<>'active' then raise exception 'This customer Khata account is not active'; end if;
 select coalesce(sum(t.amount_paise-coalesce(a.allocated,0)),0)::bigint into v_outstanding
 from public.khata_transactions t
 left join lateral (select sum(x.amount_paise)::bigint as allocated from public.khata_repayment_allocations x where x.credit_transaction_id=t.id) a on true
 where t.store_id=p_store_id and t.customer_id=p_customer_id and t.transaction_type in ('credit_sale','opening_balance');
 if v_account.credit_limit_paise>0 and v_outstanding+p_amount_paise>v_account.credit_limit_paise then raise exception 'This credit entry exceeds the customer credit limit'; end if;
 insert into public.khata_transactions(store_id,organization_id,customer_id,transaction_type,amount_paise,due_date,reference_number,note,request_id,created_by)
 values(p_store_id,v_org_id,p_customer_id,v_type,p_amount_paise,p_due_date,btrim(p_reference_number),nullif(btrim(p_note),''),p_request_id,auth.uid()) returning id into v_id;
 return v_id;
end;
$$;
revoke all on function public.get_lokli_khata_customers(uuid) from public,anon;
revoke all on function public.record_lokli_khata_credit(uuid,uuid,bigint,date,text,text,uuid,boolean) from public,anon;
grant execute on function public.get_lokli_khata_customers(uuid) to authenticated;
grant execute on function public.record_lokli_khata_credit(uuid,uuid,bigint,date,text,text,uuid,boolean) to authenticated;