update public.store_order_items set fulfilment_status='fulfilled'
where store_order_id in (select id from public.store_orders where status='delivered') and fulfilment_status='billed';
revoke all on function public.handle_new_auth_user() from public,anon,authenticated;
revoke all on function public.rls_auto_enable() from public,anon,authenticated;
revoke all on function public.set_lokli_pos_online_order_customer() from public,anon,authenticated;
