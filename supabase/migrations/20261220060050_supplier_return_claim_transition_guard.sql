create or replace function public.respond_lokli_supplier_return_claim(
 p_claim_id uuid,p_action text,p_note text default null,p_tracking_reference text default null,p_credit_note_reference text default null
) returns text language plpgsql security definer set search_path=''
as $function$
declare v_claim public.supplier_return_claims%rowtype;v_next text;
begin
 if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
 select * into v_claim from public.supplier_return_claims where id=p_claim_id for update;
 if not found then raise exception 'Return claim not found'; end if;
 if not private.is_lokli_org_member(v_claim.supplier_organization_id,'supplier') then raise exception 'Only the linked supplier can respond' using errcode='42501'; end if;
 v_next:=case p_action when 'acknowledge' then 'acknowledged' when 'approve' then 'approved' when 'reject' then 'rejected'
  when 'schedule_collection' then 'collection_pending' when 'mark_received' then 'received'
  when 'request_credit' then 'credit_pending' when 'mark_credited' then 'credited' else null end;
 if v_next is null then raise exception 'Unsupported return claim action'; end if;
 if p_action='acknowledge' and v_claim.status<>'submitted' then raise exception 'Only newly submitted claims can be acknowledged'; end if;
 if p_action in ('approve','reject','schedule_collection') and v_claim.status not in ('submitted','acknowledged') then raise exception 'This claim has already moved beyond supplier review'; end if;
 if p_action='mark_received' and v_claim.status not in ('approved','collection_pending') then raise exception 'Approve the claim or schedule collection before marking goods received'; end if;
 if p_action='request_credit' and v_claim.status<>'received' then raise exception 'Mark the returned goods received before requesting a credit'; end if;
 if p_action='mark_credited' and v_claim.status<>'credit_pending' then raise exception 'A credit must be pending before it can be marked credited'; end if;
 if p_action='mark_credited' and nullif(btrim(p_credit_note_reference),'') is null then raise exception 'Enter the credit note reference before marking the claim credited'; end if;
 update public.supplier_return_claims set status=v_next,supplier_response=coalesce(nullif(btrim(p_note),''),supplier_response),
  tracking_reference=coalesce(nullif(btrim(p_tracking_reference),''),tracking_reference),
  credit_note_reference=case when p_action='mark_credited' then btrim(p_credit_note_reference) else credit_note_reference end,
  responded_by=auth.uid(),responded_at=now(),updated_at=now() where id=p_claim_id;
 insert into public.supplier_return_claim_events(claim_id,from_status,to_status,actor_organization_id,actor_user_id,note)
 values(p_claim_id,v_claim.status,v_next,v_claim.supplier_organization_id,auth.uid(),nullif(btrim(p_note),''));
 return v_next;
end;
$function$;
revoke all on function public.respond_lokli_supplier_return_claim(uuid,text,text,text,text) from public,anon;
grant execute on function public.respond_lokli_supplier_return_claim(uuid,text,text,text,text) to authenticated;
