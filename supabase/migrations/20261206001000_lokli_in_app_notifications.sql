-- Recipient-scoped in-app order notifications for customers and retailer store teams.
create table if not exists public.user_notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_user_id uuid not null references auth.users(id) on delete cascade,
  notification_type text not null check (notification_type in ('store_new_order','order_status_update')),
  store_id uuid references public.stores(id) on delete cascade,
  store_order_id uuid references public.store_orders(id) on delete cascade,
  source_event_id uuid references public.store_order_events(id) on delete cascade,
  title text not null check (length(title) between 1 and 160),
  body text not null check (length(body) between 1 and 500),
  target_path text not null check (target_path in ('/retailer/orders','/customer/orders')),
  created_at timestamptz not null default now(),
  read_at timestamptz,
  constraint user_notifications_order_required check (store_order_id is not null)
);

create index if not exists user_notifications_recipient_created_idx
  on public.user_notifications(recipient_user_id, created_at desc);
create index if not exists user_notifications_unread_idx
  on public.user_notifications(recipient_user_id, created_at desc)
  where read_at is null;
create unique index if not exists user_notifications_new_order_once
  on public.user_notifications(store_order_id, recipient_user_id)
  where notification_type = 'store_new_order';
create unique index if not exists user_notifications_event_once
  on public.user_notifications(source_event_id, recipient_user_id)
  where source_event_id is not null;

alter table public.user_notifications enable row level security;
revoke all on table public.user_notifications from public, anon, authenticated;
grant select (id, recipient_user_id, notification_type, store_id, store_order_id, title, body, target_path, created_at, read_at)
  on table public.user_notifications to authenticated;
grant update (read_at) on table public.user_notifications to authenticated;

drop policy if exists user_notifications_read_own on public.user_notifications;
create policy user_notifications_read_own
  on public.user_notifications for select to authenticated
  using (recipient_user_id = (select auth.uid()));

drop policy if exists user_notifications_mark_own_read on public.user_notifications;
create policy user_notifications_mark_own_read
  on public.user_notifications for update to authenticated
  using (recipient_user_id = (select auth.uid()))
  with check (recipient_user_id = (select auth.uid()));

create or replace function private.notify_lokli_new_store_order()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_member_id uuid;
begin
  for v_member_id in
    select distinct members.user_id
    from (
      select sm.user_id
      from public.store_memberships sm
      where sm.store_id = new.store_id
        and sm.status = 'active'
        and sm.role in ('owner','admin','manager','cashier')
      union
      select om.user_id
      from public.organization_memberships om
      where om.organization_id = new.organization_id
        and om.status = 'active'
        and om.role in ('owner','admin')
    ) members
    where members.user_id is not null
      and members.user_id <> new.customer_id
  loop
    insert into public.user_notifications (
      recipient_user_id, notification_type, store_id, store_order_id,
      title, body, target_path
    ) values (
      v_member_id, 'store_new_order', new.store_id, new.id,
      'New online order',
      'Order ' || new.order_number || ' has been placed. Review availability and accept it.',
      '/retailer/orders'
    )
    on conflict do nothing;
  end loop;
  return new;
end;
$function$;

create or replace function private.notify_lokli_order_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_title text;
  v_body text;
begin
  if new.new_status not in (
    'accepted','preparing','ready_for_dispatch','out_for_delivery',
    'delivered','rejected','cancelled'
  ) then
    return new;
  end if;

  v_title := case new.new_status
    when 'accepted' then 'Your order was accepted'
    when 'preparing' then 'Your order is being prepared'
    when 'ready_for_dispatch' then 'Your order is ready'
    when 'out_for_delivery' then 'Your order is on the way'
    when 'delivered' then 'Your order was delivered'
    when 'rejected' then 'Store could not accept your order'
    when 'cancelled' then 'Your order was cancelled'
    else 'Your order was updated'
  end;
  v_body := case new.new_status
    when 'accepted' then 'The store accepted order ' || (select so.order_number from public.store_orders so where so.id = new.store_order_id) || '.'
    when 'preparing' then 'The store has started preparing your order.'
    when 'ready_for_dispatch' then 'Your order is packed and ready for dispatch.'
    when 'out_for_delivery' then 'Your order has been dispatched and is on the way.'
    when 'delivered' then 'Your order has been marked delivered.'
    when 'rejected' then 'The store could not fulfil this order. Check your order details for the latest status.'
    when 'cancelled' then 'The store cancelled this order. Check your order details for the latest status.'
    else 'Your order status has changed.'
  end;

  insert into public.user_notifications (
    recipient_user_id, notification_type, store_id, store_order_id,
    source_event_id, title, body, target_path
  )
  select so.customer_id, 'order_status_update', new.store_id, new.store_order_id,
    new.id, v_title, v_body, '/customer/orders'
  from public.store_orders so
  where so.id = new.store_order_id
  on conflict do nothing;

  return new;
end;
$function$;

revoke all on function private.notify_lokli_new_store_order() from public, anon, authenticated;
revoke all on function private.notify_lokli_order_status() from public, anon, authenticated;

drop trigger if exists lokli_notify_new_store_order on public.store_orders;
create trigger lokli_notify_new_store_order
after insert on public.store_orders
for each row execute function private.notify_lokli_new_store_order();

drop trigger if exists lokli_notify_order_status on public.store_order_events;
create trigger lokli_notify_order_status
after insert on public.store_order_events
for each row execute function private.notify_lokli_order_status();

do $publication$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'user_notifications'
  ) then
    alter publication supabase_realtime add table public.user_notifications;
  end if;
end
$publication$;
