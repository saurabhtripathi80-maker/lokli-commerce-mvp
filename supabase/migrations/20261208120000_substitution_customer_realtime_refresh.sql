create or replace function private.touch_lokli_order_on_substitution()
returns trigger language plpgsql security definer set search_path=''
as $function$
begin
 update public.store_orders set updated_at=now() where id=new.store_order_id;
 return new;
end;
$function$;
revoke all on function private.touch_lokli_order_on_substitution() from public,anon,authenticated;
drop trigger if exists touch_lokli_order_on_substitution on public.store_order_substitution_proposals;
create trigger touch_lokli_order_on_substitution
after insert or update of status on public.store_order_substitution_proposals
for each row execute function private.touch_lokli_order_on_substitution();
