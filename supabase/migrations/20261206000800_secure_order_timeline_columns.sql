-- Keep internal event notes and actor IDs out of direct customer/table reads.
drop policy if exists store_order_events_customer_read on public.store_order_events;
revoke select on table public.store_order_events from authenticated;
grant select (id, store_order_id, store_id, event_type, previous_status, new_status, created_at)
on table public.store_order_events to authenticated;

-- Return only timeline-safe fields; notes are visible to authorized store staff, never customers.
create or replace function public.get_lokli_order_timeline(p_store_order_ids uuid[])
returns table (
  id uuid, store_order_id uuid, event_type text, previous_status text,
  new_status text, note text, created_at timestamptz
)
language plpgsql security definer set search_path = ''
as $function$
declare v_user_id uuid := (select auth.uid());
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_store_order_ids is null or cardinality(p_store_order_ids) > 100 then
    raise exception 'Provide up to 100 order IDs' using errcode = '22023';
  end if;
  return query
  select e.id, e.store_order_id, e.event_type, e.previous_status, e.new_status,
    case when so.customer_id = v_user_id then null else e.note end, e.created_at
  from public.store_order_events e
  join public.store_orders so on so.id = e.store_order_id
  where e.store_order_id = any(p_store_order_ids)
    and (so.customer_id = v_user_id or private.has_store_permission(so.store_id, 'orders.read'))
  order by e.created_at asc;
end;
$function$;
revoke all on function public.get_lokli_order_timeline(uuid[]) from public, anon;
grant execute on function public.get_lokli_order_timeline(uuid[]) to authenticated;
