-- Expand the original notification constraint before adding customer-facing
-- order/substitution notification types used by the triggers below.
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

create or replace function private.notify_lokli_customer_order_status()
returns trigger language plpgsql security definer set search_path=''
as $$
declare v_title text; v_body text; v_type text;
begin
 if old.status is not distinct from new.status then return new; end if;
 case new.status
  when 'accepted' then v_type:='order_accepted'; v_title:='Store accepted your order'; v_body:='The store has accepted order '||new.order_number||'.';
  when 'preparing' then v_type:='order_preparing'; v_title:='Your order is being prepared'; v_body:='The store is preparing order '||new.order_number||'.';
  when 'ready_for_dispatch' then v_type:='order_ready'; v_title:='Your order is ready'; v_body:='Order '||new.order_number||' is ready for delivery.';
  when 'out_for_delivery' then v_type:='order_out_for_delivery'; v_title:='Your order is on the way'; v_body:='Order '||new.order_number||' has been handed to the delivery team.';
  when 'delivered' then v_type:='order_delivered'; v_title:='Order delivered'; v_body:='Order '||new.order_number||' has been marked delivered.';
  when 'cancelled' then v_type:='order_cancelled'; v_title:='Order cancelled'; v_body:='Order '||new.order_number||' has been cancelled.';
  when 'rejected' then v_type:='order_rejected'; v_title:='Store could not fulfil your order'; v_body:='The store could not fulfil order '||new.order_number||'.';
  else return new;
 end case;
 insert into public.user_notifications(recipient_user_id,notification_type,store_id,store_order_id,title,body,target_path)
 values(new.customer_id,v_type,new.store_id,new.id,v_title,v_body,'/customer/orders');
 return new;
end; $$;
revoke all on function private.notify_lokli_customer_order_status() from public,anon,authenticated;
drop trigger if exists lokli_notify_customer_order_status on public.store_orders;
create trigger lokli_notify_customer_order_status after update of status on public.store_orders
for each row when (old.status is distinct from new.status) execute function private.notify_lokli_customer_order_status();
create or replace function private.notify_lokli_customer_substitution()
returns trigger language plpgsql security definer set search_path=''
as $$
declare v_customer uuid; v_order_number text; v_title text; v_body text; v_type text;
begin
 select customer_id,order_number into v_customer,v_order_number from public.store_orders where id=new.store_order_id;
 if v_customer is null then return new; end if;
 if tg_op='INSERT' then
  v_type:='substitution_proposed'; v_title:='Store suggested a replacement';
  v_body:='The store suggested '||new.product_title_snapshot||' for order '||v_order_number||'. Review it in your orders.';
 elsif new.status is distinct from old.status and new.status='accepted' then
  v_type:='substitution_accepted'; v_title:='Replacement approved'; v_body:='Your replacement for order '||v_order_number||' has been confirmed.';
 elsif new.status is distinct from old.status and new.status='rejected' then
  v_type:='substitution_rejected'; v_title:='Replacement declined'; v_body:='Your replacement suggestion for order '||v_order_number||' was declined.';
 else return new;
 end if;
 insert into public.user_notifications(recipient_user_id,notification_type,store_id,store_order_id,title,body,target_path)
 values(v_customer,v_type,new.store_id,new.store_order_id,v_title,v_body,'/customer/orders');
 return new;
end; $$;
revoke all on function private.notify_lokli_customer_substitution() from public,anon,authenticated;
drop trigger if exists lokli_notify_customer_substitution on public.store_order_substitution_proposals;
create trigger lokli_notify_customer_substitution after insert or update of status on public.store_order_substitution_proposals for each row execute function private.notify_lokli_customer_substitution();
