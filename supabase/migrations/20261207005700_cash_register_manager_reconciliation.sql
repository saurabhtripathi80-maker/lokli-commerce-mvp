-- Manager review and daily reconciliation of cashier shifts.
alter table public.cash_register_shifts
 add column if not exists manager_review_status text not null default 'pending' check(manager_review_status in ('pending','approved','flagged')),
 add column if not exists manager_reviewed_by uuid references auth.users(id) on delete restrict,
 add column if not exists manager_reviewed_at timestamptz,
 add column if not exists manager_review_note text;
create table if not exists public.cash_register_shift_reviews(
 id uuid primary key default gen_random_uuid(),
 shift_id uuid not null references public.cash_register_shifts(id) on delete restrict,
 store_id uuid not null references public.stores(id) on delete restrict,
 reviewed_by uuid not null references auth.users(id) on delete restrict,
 decision text not null check(decision in ('approved','flagged')),
 note text,request_id uuid not null,created_at timestamptz not null default now(),unique(shift_id,request_id)
);
alter table public.cash_register_shift_reviews enable row level security;
revoke all on public.cash_register_shift_reviews from anon,authenticated;
grant select on public.cash_register_shift_reviews to authenticated;
drop policy if exists cash_register_reviews_read_store on public.cash_register_shift_reviews;
create policy cash_register_reviews_read_store on public.cash_register_shift_reviews for select to authenticated using(private.has_store_permission(store_id,'reports.read'));

create or replace function public.get_lokli_cash_register_reconciliation(p_store_id uuid,p_from_date date default null,p_to_date date default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_uid uuid:=(select auth.uid());v_from date:=coalesce(p_from_date,(now() at time zone 'Asia/Kolkata')::date-6);
 v_to date:=coalesce(p_to_date,(now() at time zone 'Asia/Kolkata')::date);v_start timestamptz;v_end timestamptz;v_rows jsonb;v_summary jsonb;
begin
 if v_uid is null or not private.has_store_permission(p_store_id,'reports.read') then raise exception 'Manager reconciliation permission required'; end if;
 if v_from>v_to or v_to-v_from>90 then raise exception 'Select a valid reconciliation period up to 91 days'; end if;
 v_start:=v_from::timestamp at time zone 'Asia/Kolkata';v_end:=(v_to+1)::timestamp at time zone 'Asia/Kolkata';
 select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'cashier_id',s.cashier_id,'cashier_name',coalesce(nullif(btrim(p.full_name),''),'Cashier'),
  'opened_at',s.opened_at,'closed_at',s.closed_at,'status',s.status,'opening_cash_paise',s.opening_cash_paise,'cash_sales_paise',s.cash_sales_paise,
  'khata_cash_paise',s.khata_cash_paise,'cash_refunds_paise',s.cash_refunds_paise,'paid_in_paise',s.paid_in_paise,'paid_out_paise',s.paid_out_paise,
  'expected_cash_paise',s.expected_cash_paise,'closing_cash_paise',s.closing_cash_paise,'variance_paise',s.variance_paise,'close_note',s.close_note,
  'manager_review_status',s.manager_review_status,'manager_review_note',s.manager_review_note,'manager_reviewed_at',s.manager_reviewed_at) order by s.opened_at desc),'[]'::jsonb)
 into v_rows from public.cash_register_shifts s left join public.profiles p on p.id=s.cashier_id
 where s.store_id=p_store_id and s.opened_at>=v_start and s.opened_at<v_end;
 select jsonb_build_object('shift_count',count(*),'closed_count',count(*) filter(where s.status='closed'),'open_count',count(*) filter(where s.status='open'),
  'pending_review_count',count(*) filter(where s.status='closed' and s.manager_review_status='pending'),
  'flagged_count',count(*) filter(where s.manager_review_status='flagged'),
  'variance_paise',coalesce(sum(s.variance_paise) filter(where s.status='closed'),0),
  'closing_cash_paise',coalesce(sum(s.closing_cash_paise) filter(where s.status='closed'),0)) into v_summary
 from public.cash_register_shifts s where s.store_id=p_store_id and s.opened_at>=v_start and s.opened_at<v_end;
 return jsonb_build_object('from_date',v_from,'to_date',v_to,'summary',v_summary,'shifts',v_rows);
end;$$;

create or replace function public.review_lokli_cash_register_shift(p_shift_id uuid,p_decision text,p_note text,p_request_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=(select auth.uid());v_shift public.cash_register_shifts%rowtype;v_review public.cash_register_shift_reviews%rowtype;
begin
 if v_uid is null then raise exception 'Authentication required'; end if;
 select * into v_shift from public.cash_register_shifts where id=p_shift_id for update;
 if not found or v_shift.status<>'closed' then raise exception 'Only a closed cashier shift can be reviewed'; end if;
 if not private.has_store_permission(v_shift.store_id,'reports.read') then raise exception 'Manager reconciliation permission denied'; end if;
 if v_uid=v_shift.cashier_id then raise exception 'Cashier cannot review their own shift'; end if;
 if p_decision not in ('approved','flagged') or p_request_id is null then raise exception 'Review decision and request ID are required'; end if;
 if p_decision='flagged' and (p_note is null or length(btrim(p_note))<3) then raise exception 'Explain why this shift is flagged'; end if;
 select * into v_review from public.cash_register_shift_reviews where shift_id=p_shift_id and request_id=p_request_id;
 if found then return jsonb_build_object('shift',to_jsonb(v_shift),'review',to_jsonb(v_review),'replayed',true); end if;
 insert into public.cash_register_shift_reviews(shift_id,store_id,reviewed_by,decision,note,request_id)
 values(p_shift_id,v_shift.store_id,v_uid,p_decision,nullif(btrim(p_note),''),p_request_id) returning * into v_review;
 update public.cash_register_shifts set manager_review_status=p_decision,manager_reviewed_by=v_uid,manager_reviewed_at=now(),
  manager_review_note=nullif(btrim(p_note),'') where id=p_shift_id returning * into v_shift;
 return jsonb_build_object('shift',to_jsonb(v_shift),'review',to_jsonb(v_review),'replayed',false);
end;$$;
revoke all on function public.get_lokli_cash_register_reconciliation(uuid,date,date) from public,anon;
revoke all on function public.review_lokli_cash_register_shift(uuid,text,text,uuid) from public,anon;
grant execute on function public.get_lokli_cash_register_reconciliation(uuid,date,date) to authenticated;
grant execute on function public.review_lokli_cash_register_shift(uuid,text,text,uuid) to authenticated;