create or replace function public.respond_lokli_customer_return(p_return_id uuid,p_action text,p_note text default null)
returns text language plpgsql security definer set search_path=''
as $function$
declare v_return public.customer_order_returns%rowtype; v_next text;
begin
 if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if p_action is null or p_action not in ('approve','reject') then raise exception 'Unsupported return decision'; end if;
 select * into v_return from public.customer_order_returns where id=p_return_id for update;
 if not found then raise exception 'Return request not found'; end if;
 if not private.has_store_permission(v_return.store_id,'orders.manage') then raise exception 'Store order permission required' using errcode='42501'; end if;
 if v_return.status<>'requested' then raise exception 'Only new return requests can be approved or rejected'; end if;
 if p_note is not null and length(btrim(p_note))>1000 then raise exception 'Note is too long'; end if;
 v_next:=case when p_action='approve' then 'approved' else 'rejected' end;
 update public.customer_order_returns set status=v_next,retailer_note=nullif(btrim(p_note),''),updated_at=now() where id=p_return_id;
 insert into public.customer_order_return_events(return_id,from_status,to_status,actor_user_id,note)
 values(p_return_id,v_return.status,v_next,auth.uid(),nullif(btrim(p_note),''));
 return v_next;
end; $function$;
revoke all on function public.respond_lokli_customer_return(uuid,text,text) from public,anon;
grant execute on function public.respond_lokli_customer_return(uuid,text,text) to authenticated;