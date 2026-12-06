-- Publish only store_orders. Event table stays off Realtime to avoid exposing internal event columns.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname='supabase_realtime' and schemaname='public' and tablename='store_orders'
  ) then
    alter publication supabase_realtime add table public.store_orders;
  end if;
end $$;
