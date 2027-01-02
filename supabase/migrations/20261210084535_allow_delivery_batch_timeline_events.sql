alter table public.store_order_events
  drop constraint if exists store_order_events_event_type_check;

alter table public.store_order_events
  add constraint store_order_events_event_type_check
  check (event_type = any (array[
    'accepted',
    'rejected',
    'preparing',
    'ready_for_dispatch',
    'out_for_delivery',
    'delivered',
    'cancelled',
    'availability_checked',
    'delivery_assigned',
    'substitution_proposed',
    'substitution_rejected',
    'substitution_accepted',
    'delivery_batch_created',
    'delivery_batch_dispatched',
    'delivery_batch_delivered',
    'delivery_batch_cancelled'
  ]::text[]));
