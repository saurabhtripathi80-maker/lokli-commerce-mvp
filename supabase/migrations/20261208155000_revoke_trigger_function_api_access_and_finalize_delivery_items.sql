update public.store_order_items set fulfilment_status='fulfilled'
where store_order_id in (select id from public.store_orders where status='delivered')
  and fulfilment_status='billed';

-- These helpers vary across older schema baselines; revoke only functions that exist.
do $revoke$
begin
  if pg_catalog.to_regprocedure('public.handle_new_auth_user()') is not null then
    execute 'revoke all on function public.handle_new_auth_user() from public,anon,authenticated';
  end if;
  if pg_catalog.to_regprocedure('public.rls_auto_enable()') is not null then
    execute 'revoke all on function public.rls_auto_enable() from public,anon,authenticated';
  end if;
  if pg_catalog.to_regprocedure('public.set_lokli_pos_online_order_customer()') is not null then
    execute 'revoke all on function public.set_lokli_pos_online_order_customer() from public,anon,authenticated';
  end if;
end;
$revoke$;
