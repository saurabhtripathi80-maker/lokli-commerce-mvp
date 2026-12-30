-- Keep the return reason constraint aligned with the customer return RPC.
-- The RPC accepts missing_item; the table constraint must accept it as well.
alter table public.customer_order_returns
  drop constraint if exists customer_order_returns_reason_check;

alter table public.customer_order_returns
  add constraint customer_order_returns_reason_check
  check (reason in ('wrong_item','damaged_on_delivery','missing_item','quality_issue','other'));
