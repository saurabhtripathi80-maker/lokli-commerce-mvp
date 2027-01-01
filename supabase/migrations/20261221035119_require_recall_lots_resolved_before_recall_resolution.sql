create or replace function public.update_lokli_supplier_recall_status(p_recall_id uuid, p_action text)
 returns text
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare v_recall public.supplier_product_recalls%rowtype;v_next text;
begin
 if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
 select * into v_recall from public.supplier_product_recalls where id=p_recall_id for update;
 if not found then raise exception 'Recall not found'; end if;
 if not private.is_lokli_org_member(v_recall.supplier_organization_id,'supplier') then
  raise exception 'Only the supplier can update recall status' using errcode='42501';
 end if;
 v_next:=case p_action when 'investigate' then 'investigating' when 'resolve' then 'resolved' when 'close' then 'closed' else null end;
 if v_next is null then raise exception 'Unsupported recall status action'; end if;
 if p_action='investigate' and v_recall.status<>'issued' then raise exception 'Only issued recalls can enter investigation'; end if;
 if p_action='resolve' and v_recall.status not in ('issued','investigating') then raise exception 'Only open recalls can be resolved'; end if;
 if p_action='resolve' and exists(
   select 1 from public.supplier_product_recall_lots
   where recall_id=p_recall_id and status not in ('returned','cleared')
 ) then
  raise exception 'All affected lots must be returned or cleared before resolving the recall';
 end if;
 if p_action='close' and v_recall.status<>'resolved' then raise exception 'Resolve the recall before closing it'; end if;
 if p_action='close' and exists(
   select 1 from public.supplier_product_recall_lots
   where recall_id=p_recall_id and status not in ('returned','cleared')
 ) then
  raise exception 'All affected lots must be returned or cleared before closing the recall';
 end if;
 update public.supplier_product_recalls set status=v_next,
  resolved_by=case when p_action in ('resolve','close') then auth.uid() else resolved_by end,
  resolved_at=case when p_action in ('resolve','close') then now() else resolved_at end,
  updated_at=now()
 where id=p_recall_id;
 return v_next;
end;
$function$;
revoke all on function public.update_lokli_supplier_recall_status(uuid,text) from public,anon;
grant execute on function public.update_lokli_supplier_recall_status(uuid,text) to authenticated;
