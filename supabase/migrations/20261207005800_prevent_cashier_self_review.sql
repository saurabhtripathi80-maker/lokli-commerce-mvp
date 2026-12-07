-- Enforce maker-checker: a cashier cannot approve or flag their own shift.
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
revoke all on function public.review_lokli_cash_register_shift(uuid,text,text,uuid) from public,anon;
grant execute on function public.review_lokli_cash_register_shift(uuid,text,text,uuid) to authenticated;