import { describe, expect, it } from "vitest";
import fs from "node:fs";

const retailerOrderManagement = fs.readFileSync(
  new URL("../client/src/components/SupabaseOrderManagement.tsx", import.meta.url),
  "utf8",
);

const retailerDeliveryCompletionPanel = fs.readFileSync(
  new URL("../client/src/components/RetailerDeliveryCompletionPanel.tsx", import.meta.url),
  "utf8",
);

const migration = fs.readFileSync(
  new URL("../supabase/migrations/20261209185425_prevent_incomplete_order_delivery.sql", import.meta.url),
  "utf8",
);
const verifiedDeliveryMigration = fs.readFileSync(
  new URL("../supabase/migrations/20261211080100_require_verified_delivery_completion.sql", import.meta.url),
  "utf8",
);
const legacyDeliveryCompletionMigration = fs.readFileSync(
  new URL("../supabase/migrations/20261211080200_fix_legacy_delivery_completion_ordering.sql", import.meta.url),
  "utf8",
);
const verifiedDeliveryCompletionFix = fs.readFileSync(
  new URL("../supabase/migrations/20261223161000_fix_verified_delivery_completion_fulfilment_status.sql", import.meta.url),
  "utf8",
);
const testModeDeliveryMigration = fs.readFileSync(
  new URL("../supabase/migrations/20261223162000_enable_dev_test_delivery_status_completion.sql", import.meta.url),
  "utf8",
);
const notificationMigration = fs.readFileSync(
  new URL("../supabase/migrations/20261211080000_expand_customer_order_notification_types.sql", import.meta.url),
  "utf8",
);

describe("online order delivery completion guard", () => {
  it("blocks delivery completion when any ordered quantity remains unavailable", () => {
    expect(migration).toContain("new.status = 'delivered'");
    expect(migration).toContain("coalesce(sum(oi.unavailable_quantity), 0)");
    expect(migration).toContain("if v_unavailable > 0 then");
    expect(migration).toContain("Order still has unavailable items");
  });

  it("requires every accepted line to be billed before delivery completion", () => {
    expect(migration).toContain("oi.accepted_quantity > 0");
    expect(migration).toContain("oi.fulfilment_status not in ('billed', 'fulfilled')");
    expect(migration).toContain("new.billing_status <> 'billed' or v_unbilled > 0");
  });

  it("fails closed for empty orders and applies to every status-update path", () => {
    expect(migration).toContain("if v_item_count = 0 then");
    expect(migration).toContain("before update of status on public.store_orders");
    expect(migration).toContain("execute function private.guard_lokli_order_delivery_completion()");
  });

  it("keeps the trigger function private and non-callable by client roles", () => {
    expect(migration).toContain("security definer");
    expect(migration).toContain("set search_path = ''");
    expect(migration).toContain("revoke all on function private.guard_lokli_order_delivery_completion() from public, anon, authenticated");
  });
});

describe("OTP-verified delivery database guard", () => {
  it("requires all accepted quantities to be fulfilled before delivery completion", () => {
    expect(verifiedDeliveryMigration).toContain("fulfilment_status <> 'fulfilled'");
    expect(verifiedDeliveryMigration).toContain("new.status = 'delivered'");
  });

  it("requires an order-level OTP for legacy delivery", () => {
    expect(verifiedDeliveryMigration).toContain("store_order_delivery_verifications");
    expect(verifiedDeliveryMigration).toContain("verified_at is not null");
    expect(verifiedDeliveryMigration).toContain("Customer OTP verification is required before delivery completion");
  });

  it("requires verified delivered quantities for batch delivery", () => {
    expect(verifiedDeliveryMigration).toContain("store_order_delivery_batch_items");
    expect(verifiedDeliveryMigration).toContain("store_order_delivery_batch_verifications");
    expect(verifiedDeliveryMigration).toContain("sum(bi.delivered_quantity)");
    expect(verifiedDeliveryMigration).toContain("Customer OTP verification is required for every delivered batch");
  });

  it("allows every customer order and substitution notification type used by its triggers", () => {
    for (const type of [
      "order_accepted", "order_preparing", "order_ready", "order_out_for_delivery",
      "order_delivered", "order_cancelled", "order_rejected",
      "substitution_proposed", "substitution_accepted", "substitution_rejected",
    ]) {
      expect(notificationMigration).toContain(`'${type}'`);
    }
  });

  it("rejects null OTP values and fulfils billed items before closing a verified order", () => {
    expect(verifiedDeliveryCompletionFix).toContain("p_otp is null or length(p_otp) <> 6");
    expect(verifiedDeliveryCompletionFix).toContain("set fulfilment_status='fulfilled'");
    expect(verifiedDeliveryCompletionFix).toContain("complete_lokli_delivery_verified");
  });

  it("marks legacy fulfilment complete before updating the order status", () => {
    const itemUpdate = legacyDeliveryCompletionMigration.indexOf("update public.store_order_items set fulfilment_status=case");
    const orderUpdate = legacyDeliveryCompletionMigration.indexOf("update public.store_orders set status='delivered'");
    expect(itemUpdate).toBeGreaterThan(-1);
    expect(orderUpdate).toBeGreaterThan(itemUpdate);
  });
});

describe("retailer order delivery controls", () => {
  it("offers one-click test-phase delivery completion from the retailer order workspace", () => {
    expect(retailerOrderManagement).not.toContain('out_for_delivery: [{ action: "delivered"');
    expect(retailerOrderManagement).not.toContain('action.action === "delivered"');
    expect(retailerOrderManagement).toContain("<RetailerDeliveryCompletionPanel");
    expect(retailerDeliveryCompletionPanel).toContain('rpc("complete_lokli_delivery_test_mode"');
    expect(retailerDeliveryCompletionPanel).toContain("Testing mode: OTP verification is temporarily disabled.");
    expect(retailerDeliveryCompletionPanel).toContain("Mark as delivered");
    expect(retailerDeliveryCompletionPanel).not.toContain("Customer delivery code");
    expect(retailerDeliveryCompletionPanel).not.toContain("Verify code");
    expect(retailerDeliveryCompletionPanel).not.toContain("one-time-code");
    expect(retailerDeliveryCompletionPanel).not.toContain('rpc("manage_lokli_store_order"');
    expect(testModeDeliveryMigration).toContain("https://bfjbotflpnpaxqdobjwv.supabase.co/auth/v1");
    expect(testModeDeliveryMigration).toContain("complete_lokli_delivery_test_mode");
  });
});
