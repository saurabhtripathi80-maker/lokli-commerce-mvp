create or replace function public.set_lokli_customer_default_address(p_address_id uuid)
returns void language plpgsql security definer set search_path=''
as $function$
declare v_user_id uuid := (select auth.uid());
begin
 if v_user_id is null then raise exception 'Authentication required.' using errcode='42501'; end if;
 if p_address_id is null then raise exception 'Address is required.' using errcode='22023'; end if;
 perform 1 from public.customer_addresses a where a.user_id=v_user_id for update;
 if not exists(select 1 from public.customer_addresses a where a.id=p_address_id and a.user_id=v_user_id) then
  raise exception 'Address not found.' using errcode='P0002';
 end if;
 update public.customer_addresses set is_default=(id=p_address_id),updated_at=pg_catalog.now() where user_id=v_user_id;
end;
$function$;

create or replace function public.delete_lokli_customer_address(p_address_id uuid)
returns jsonb language plpgsql security definer set search_path=''
as $function$
declare v_user_id uuid := (select auth.uid()); v_was_default boolean; v_next_id uuid;
begin
 if v_user_id is null then raise exception 'Authentication required.' using errcode='42501'; end if;
 if p_address_id is null then raise exception 'Address is required.' using errcode='22023'; end if;
 perform 1 from public.customer_addresses a where a.user_id=v_user_id for update;
 delete from public.customer_addresses a where a.id=p_address_id and a.user_id=v_user_id returning a.is_default into v_was_default;
 if not found then raise exception 'Address not found.' using errcode='P0002'; end if;
 if coalesce(v_was_default,false) then
  select a.id into v_next_id from public.customer_addresses a where a.user_id=v_user_id order by a.created_at desc limit 1;
  if v_next_id is not null then update public.customer_addresses set is_default=true,updated_at=pg_catalog.now() where id=v_next_id and user_id=v_user_id; end if;
 end if;
 return pg_catalog.jsonb_build_object('deleted',true,'new_default_address_id',v_next_id);
end;
$function$;
revoke all on function public.set_lokli_customer_default_address(uuid) from public,anon;
revoke all on function public.delete_lokli_customer_address(uuid) from public,anon;
grant execute on function public.set_lokli_customer_default_address(uuid) to authenticated;
grant execute on function public.delete_lokli_customer_address(uuid) to authenticated;