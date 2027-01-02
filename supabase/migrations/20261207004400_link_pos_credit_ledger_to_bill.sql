alter table public.khata_transactions
 add column if not exists source_pos_sale_id uuid references public.pos_sales(id) on delete restrict;
create unique index if not exists khata_transactions_source_pos_sale_uidx
 on public.khata_transactions(store_id,source_pos_sale_id) where source_pos_sale_id is not null;

do $$
declare v_def text; v_old text; v_new text;
begin
 select pg_get_functiondef('public.create_lokli_pos_sale(uuid,uuid,jsonb,jsonb,text,uuid,date)'::regprocedure) into v_def;
 v_old:='    insert into public.khata_transactions(store_id,organization_id,customer_id,transaction_type,amount_paise,due_date,reference_number,note,request_id,created_by)
    values(p_store_id,v_org_id,p_customer_id,''credit_sale'',v_credit_amount,p_credit_due_date,v_sale_number,''POS credit bill ''||v_sale_number,p_request_id,v_user_id);';
 v_new:='    insert into public.khata_transactions(store_id,organization_id,customer_id,transaction_type,amount_paise,due_date,reference_number,note,request_id,created_by,source_pos_sale_id)
    values(p_store_id,v_org_id,p_customer_id,''credit_sale'',v_credit_amount,p_credit_due_date,v_sale_number,''POS credit bill ''||v_sale_number,p_request_id,v_user_id,v_sale_id);';
 if position(v_old in v_def)=0 then raise exception 'POS Khata ledger insertion point not found'; end if;
 v_def:=replace(v_def,v_old,v_new);
 execute v_def;
end;
$$;
revoke all on function public.create_lokli_pos_sale(uuid,uuid,jsonb,jsonb,text,uuid,date) from public,anon;
grant execute on function public.create_lokli_pos_sale(uuid,uuid,jsonb,jsonb,text,uuid,date) to authenticated;