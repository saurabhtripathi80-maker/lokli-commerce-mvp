-- Expand the original notification event constraint for customer order lifecycle
-- and substitution events emitted by the notification triggers.
begin;

alter table public.user_notifications
  drop constraint if exists user_notifications_notification_type_check;

alter table public.user_notifications
  add constraint user_notifications_notification_type_check
  check (notification_type in (
    'store_new_order',
    'order_status_update',
    'order_accepted',
    'order_preparing',
    'order_ready',
    'order_out_for_delivery',
    'order_delivered',
    'order_cancelled',
    'order_rejected',
    'substitution_proposed',
    'substitution_accepted',
    'substitution_rejected'
  ));

commit;
