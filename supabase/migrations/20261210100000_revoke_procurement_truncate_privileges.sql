-- API roles must never be able to TRUNCATE procurement records.
-- Revoke only TRUNCATE; retain the separately granted row-level operations.
revoke truncate on table
  public.purchase_orders,
  public.purchase_order_items,
  public.purchase_order_dispatches,
  public.purchase_order_dispatch_items,
  public.purchase_goods_receipts,
  public.purchase_goods_receipt_items,
  public.purchase_supplier_invoices,
  public.purchase_supplier_invoice_payments
from public, anon, authenticated;
