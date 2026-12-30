-- Keep order creation and lifecycle writes behind the permission-checked SECURITY DEFINER RPCs.
-- Customer and retailer clients only need SELECT access to these order records.
REVOKE INSERT, UPDATE, DELETE
ON TABLE public.checkout_groups, public.store_orders, public.store_order_items
FROM authenticated;
