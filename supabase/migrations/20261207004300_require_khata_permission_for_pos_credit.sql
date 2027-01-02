do $$
declare v_def text; v_old text; v_new text;
begin
 select pg_get_functiondef('public.create_lokli_pos_sale(uuid,uuid,jsonb,jsonb,text,uuid,date)'::regprocedure) into v_def;
 v_old:='  if v_credit_amount > 0 then
    insert into public.khata_accounts';
 v_new:='  if v_credit_amount > 0 then
    if not private.has_store_permission(p_store_id,''khata.manage'') then
      raise exception ''Khata permission required to create a credit bill'' using errcode = ''42501'';
    end if;
    insert into public.khata_accounts';
 if position(v_old in v_def)=0 then raise exception 'POS credit insertion point not found'; end if;
 v_def:=replace(v_def,v_old,v_new);
 execute v_def;
end;
$$;
revoke all on function public.create_lokli_pos_sale(uuid,uuid,jsonb,jsonb,text,uuid,date) from public,anon;
grant execute on function public.create_lokli_pos_sale(uuid,uuid,jsonb,jsonb,text,uuid,date) to authenticated;