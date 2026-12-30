import { describe, expect, it } from "vitest";
import fs from "node:fs";

const migration = fs.readFileSync(
  new URL("../supabase/migrations/20261207000200_group_buy_booking_hardening.sql", import.meta.url),
  "utf8",
);
const customerPage = fs.readFileSync(
  new URL("../client/src/pages/CustomerGroupBuying.tsx", import.meta.url),
  "utf8",
);
const supplierPage = fs.readFileSync(
  new URL("../client/src/pages/SupplierGroupBuying.tsx", import.meta.url),
  "utf8",
);
const conversionMigration = fs.readFileSync(
  new URL("../supabase/migrations/20261209130000_group_buy_booking_order_conversion.sql", import.meta.url),
  "utf8",
);
const historyRlsMigration = fs.readFileSync(
  new URL("../supabase/migrations/20261209130500_group_buy_booking_history_rls.sql", import.meta.url),
  "utf8",
);
const retailerOrderManagement = fs.readFileSync(
  new URL("../client/src/components/SupabaseOrderManagement.tsx", import.meta.url),
  "utf8",
);
const customerOrderNotifications = fs.readFileSync(
  new URL("../supabase/migrations/20261208143000_customer_order_and_substitution_in_app_notifications.sql", import.meta.url),
  "utf8",
);

describe("Group Buying booking safeguards", () => {
  it("serializes customer bookings against the campaign row before checking capacity", () => {
    const booking = migration.split("create or replace function private.book_lokli_market_group_buy")[1]
      ?.split("create or replace function private.book_lokli_supplier_group_buy")[0] ?? "";
    expect(booking).toContain("auth.uid() is null");
    expect(booking).toMatch(/from public\.market_group_buy_campaigns where id=p_campaign_id for update/i);
    expect(booking).toContain("v_item.max_quantity_per_customer");
    expect(booking).toContain("v_item.max_total_quantity");
    expect(booking).toContain("b.status='booked'");
  });

  it("validates the selected campaign SKU and snapshots the current store offer price", () => {
    const booking = migration.split("create or replace function private.book_lokli_market_group_buy")[1]
      ?.split("create or replace function private.book_lokli_supplier_group_buy")[0] ?? "";
    expect(booking).toContain("v_item.selection_type='product'");
    expect(booking).toContain("v_item.selection_type='category'");
    expect(booking).toMatch(/from public\.store_product_offers[\s\S]*status='published' and available_for_sale/i);
    expect(booking).toContain("regular_price_paise,deal_price_paise");
    expect(booking).toContain("'payment_required',false");
  });

  it("requires an active retailer organisation membership for supplier bulk bookings", () => {
    const booking = migration.split("create or replace function private.book_lokli_supplier_group_buy")[1] ?? "";
    expect(booking).toContain("private.is_lokli_org_member(p_retailer_organization_id,'retailer')");
    expect(booking).toContain("p_retailer_organization_id");
    expect(supplierPage).toContain('p_retailer_organization_id:selectedOrg');
  });

  it("keeps the customer-facing booking promise explicit: no payment or stock reservation yet", () => {
    expect(customerPage).toContain("it does not collect payment or reserve stock.");
    expect(customerPage).toContain("place a COD order");
    expect(customerPage).toContain('rpc("book_lokli_market_group_buy"');
  });
});

describe("Group Buying order conversion", () => {
  it("creates COD checkout and a retailer child order only after campaign expiry", () => {
    expect(conversionMigration).toContain("v_campaign.ends_at > now()");
    expect(conversionMigration).toContain("set status = 'completed'");
    expect(conversionMigration).toContain("'placed', 'cod_due', 'cod'");
    expect(conversionMigration).toContain("'payment_method', 'cod'");
    expect(conversionMigration).toContain("insert into public.store_orders");
    expect(conversionMigration).toContain("v_item.deal_price_paise");
    expect(conversionMigration).toContain("stock_reserved', false");
  });

  it("uses saved deal-price snapshots and defers stock reservation to retailer acceptance", () => {
    expect(conversionMigration).toContain("bi.regular_price_paise");
    expect(conversionMigration).toContain("bi.deal_price_paise");
    expect(conversionMigration).toContain("no stock reservation occurs until the retailer accepts");
    expect(conversionMigration).not.toContain("record_lokli_inventory_movement(");
    expect(conversionMigration).not.toContain("manage_lokli_store_order(");
  });

  it("makes conversion idempotent and blocks conversion of cancelled bookings", () => {
    expect(conversionMigration).toContain("if v_booking.status = 'converted' then");
    expect(conversionMigration).toContain("'idempotent_replay', true");
    expect(conversionMigration).toContain("if v_booking.status <> 'booked' then");
    expect(conversionMigration).toContain("status = 'converted'");
    expect(conversionMigration).toContain("unique index if not exists market_group_buy_bookings_store_order_uidx");
  });

  it("allows customers to cancel a booking before conversion but not an order", () => {
    expect(conversionMigration).toContain("private.cancel_lokli_market_group_buy_booking");
    expect(conversionMigration).toContain("if v_booking.status = 'converted' then");
    expect(conversionMigration).toContain("set status='cancelled',cancelled_at=now()");
    expect(conversionMigration).toContain("cancellation_reason=nullif(btrim(p_reason),'')");
  });

  it("exposes only authenticated customer conversion and cancellation RPCs", () => {
    expect(conversionMigration).toContain("revoke all on function public.convert_lokli_market_group_buy_booking(uuid,uuid,text) from public, anon");
    expect(conversionMigration).toContain("grant execute on function public.convert_lokli_market_group_buy_booking(uuid,uuid,text) to authenticated");
    expect(conversionMigration).toContain("revoke all on function public.cancel_lokli_market_group_buy_booking(uuid,text) from public, anon");
    expect(conversionMigration).toContain("grant execute on function public.cancel_lokli_market_group_buy_booking(uuid,text) to authenticated");
  });

  it("shows booking conversion and cancellation controls to the customer", () => {
    expect(customerPage).toContain('rpc("convert_lokli_market_group_buy_booking"');
    expect(customerPage).toContain('rpc("cancel_lokli_market_group_buy_booking"');
    expect(customerPage).toContain("Place COD order");
    expect(customerPage).toContain("Your Group Buying bookings");
  });
});

describe("Group Buying closed campaign history access", () => {
  it("allows only the customer's own completed or cancelled campaign booking to reveal campaign metadata", () => {
    expect(historyRlsMigration).toContain("private.can_read_lokli_market_group_buy_campaign");
    expect(historyRlsMigration).toContain("b.customer_id = (select auth.uid())");
    expect(historyRlsMigration).toContain("status in ('completed','cancelled')");
    expect(historyRlsMigration).toContain("drop policy if exists market_group_buy_campaign_read");
  });

  it("keeps the ownership helper private and unavailable to anonymous users", () => {
    expect(historyRlsMigration).toContain("security definer");
    expect(historyRlsMigration).toContain("set search_path = ''");
    expect(historyRlsMigration).toContain("revoke all on function private.can_read_lokli_market_group_buy_campaign(uuid) from public, anon");
    expect(historyRlsMigration).toContain("grant execute on function private.can_read_lokli_market_group_buy_campaign(uuid) to authenticated");
  });

  it("labels converted group-buy orders in the retailer order workspace without blocking regular orders", () => {
    expect(retailerOrderManagement).toContain('from("market_group_buy_bookings").select("store_order_id")');
    expect(retailerOrderManagement).toContain('setGroupBuyingOrderIds(new Set');
    expect(retailerOrderManagement).toContain("Group Buying · COD");
    expect(retailerOrderManagement).toContain("Line discounts show the saving against the regular price.");
    expect(retailerOrderManagement).toContain("Best-effort source marker");
    expect(retailerOrderManagement).toContain("discount_paise,line_total_paise");
    expect(retailerOrderManagement).toContain("Saved {money(Number(item.discount_paise))}");
  });

  it("shows linked COD order status and uses the existing pre-acceptance customer cancellation RPC", () => {
    expect(customerPage).toContain('from("store_orders").select("id,order_number,status,billing_status,payment_status,grand_total_paise")');
    expect(customerPage).toContain('rpc("cancel_lokli_customer_order"');
    expect(customerPage).toContain('status==="placed"&&linkedOrders[booking.store_order_id??""]?.billing_status==="not_billed"');
    expect(customerPage).toContain("No payment refund was needed because payment had not been collected.");
  });

  it("already sends an in-app customer notification when a retailer or customer cancels an order", () => {
    expect(customerOrderNotifications).toContain("when 'cancelled' then v_type:='order_cancelled'");
    expect(customerOrderNotifications).toContain("when 'rejected' then v_type:='order_rejected'");
    expect(customerOrderNotifications).toContain("after update of status on public.store_orders");
  });
});


const cancelledCodPaymentMigration = fs.readFileSync(
  new URL("../supabase/migrations/20261209131000_cancelled_cod_payment_reconciliation.sql", import.meta.url),
  "utf8",
);

describe("Cancelled COD payment reconciliation", () => {
  it("adds a cancelled payment state to store orders and checkout groups", () => {
    expect(cancelledCodPaymentMigration).toContain("store_orders_payment_status_check");
    expect(cancelledCodPaymentMigration).toContain("checkout_groups_payment_status_check");
    expect(cancelledCodPaymentMigration).toContain("'cod_due','cancelled'");
  });

  it("marks only unpaid, unbilled cancelled or rejected orders as cancelled payment", () => {
    expect(cancelledCodPaymentMigration).toContain("new.status in ('rejected','cancelled')");
    expect(cancelledCodPaymentMigration).toContain("new.billing_status = 'not_billed'");
    expect(cancelledCodPaymentMigration).toContain("new.payment_status in ('cod_due','pending','failed')");
    expect(cancelledCodPaymentMigration).toContain("set payment_status = 'cancelled'");
    expect(cancelledCodPaymentMigration).not.toContain("set payment_status = 'cancelled' where payment_status = 'paid'");
  });

  it("preserves captured or authorised payment states for the refund or void workflow", () => {
    expect(cancelledCodPaymentMigration).toContain("'authorized','paid','partially_refunded','refunded'");
    expect(cancelledCodPaymentMigration).toContain("Paid or authorised payments");
  });

  it("keeps checkout-group COD due when another child order still has COD outstanding", () => {
    expect(cancelledCodPaymentMigration).toContain("where so.checkout_group_id = v_group_id and so.payment_status = 'cod_due'");
    expect(cancelledCodPaymentMigration).toContain("when not exists (");
    expect(cancelledCodPaymentMigration).toContain("so.payment_status <> 'cancelled'");
  });

  it("marks the checkout group cancelled only when every child payment is cancelled", () => {
    expect(cancelledCodPaymentMigration).toContain("then 'cancelled'");
    expect(cancelledCodPaymentMigration).toContain("payment_status = case");
  });

  it("backfills previously cancelled unbilled COD orders without writing a refund", () => {
    expect(cancelledCodPaymentMigration).toContain("where status in ('rejected','cancelled')");
    expect(cancelledCodPaymentMigration).toContain("and payment_status in ('cod_due','pending','failed')");
    expect(cancelledCodPaymentMigration).not.toContain("insert into public.pos_payment_refunds");
  });
});


describe("Cancelled COD payment status presentation", () => {
  it("shows a clear no-collection label in the retailer order workspace", () => {
    expect(retailerOrderManagement).toContain('cancelled: "Cancelled · no collection due"');
    expect(retailerOrderManagement).toContain("{paymentStatusLabel(order.payment_status)}");
    expect(retailerOrderManagement).toContain("Payment: {paymentStatusLabel(selected.payment_status)}");
  });

  it("explains to customers that a cancelled unpaid COD order needs no refund", () => {
    expect(customerPage).toContain('cancelled:"Cancelled · no collection due"');
    expect(customerPage).toContain('?.payment_status==="cancelled"');
    expect(customerPage).toContain("No payment was collected, so no refund is due.");
  });
});
