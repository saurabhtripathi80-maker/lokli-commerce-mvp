alter publication supabase_realtime add table public.customer_order_returns;
alter publication supabase_realtime add table public.customer_order_return_items;
alter publication supabase_realtime add table public.customer_order_return_events;
alter publication supabase_realtime add table public.store_return_quarantine;
alter table public.customer_order_returns replica identity full;
alter table public.customer_order_return_items replica identity full;
alter table public.customer_order_return_events replica identity full;
alter table public.store_return_quarantine replica identity full;