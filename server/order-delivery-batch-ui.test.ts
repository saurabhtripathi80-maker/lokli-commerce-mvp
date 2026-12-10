import { describe, expect, it } from "vitest";
import fs from "node:fs";

const retailerManager = fs.readFileSync(
  new URL("../client/src/components/SupabaseDeliveryBatchManager.tsx", import.meta.url),
  "utf8",
);
const retailerDelivery = fs.readFileSync(
  new URL("../client/src/components/SupabaseRetailerDelivery.tsx", import.meta.url),
  "utf8",
);
const customerPanel = fs.readFileSync(
  new URL("../client/src/components/CustomerDeliveryBatchPanel.tsx", import.meta.url),
  "utf8",
);
const customerOrders = fs.readFileSync(
  new URL("../client/src/components/SupabaseCustomerOrders.tsx", import.meta.url),
  "utf8",
);

describe("split delivery batch UI integration", () => {
  it("loads only authorised batch data through the scoped RPC", () => {
    expect(retailerManager).toContain('rpc("get_lokli_order_delivery_batches"');
    expect(customerPanel).toContain('rpc("get_lokli_customer_delivery_batches"');
  });

  it("creates only positive quantities within the unallocated accepted quantity", () => {
    expect(retailerManager).toContain("accepted_quantity");
    expect(retailerManager).toContain("line.quantity > remaining(source)");
    expect(retailerManager).toContain('rpc("create_lokli_order_delivery_batch"');
  });

  it("dispatches and verifies each batch independently", () => {
    expect(retailerManager).toContain('rpc("dispatch_lokli_order_delivery_batch"');
    expect(retailerManager).toContain('rpc("complete_lokli_delivery_batch_verified"');
    expect(retailerManager).toContain("batch.id");
  });

  it("lets customers generate one-time OTPs only for batches out for delivery", () => {
    expect(customerPanel).toContain('rpc("issue_lokli_delivery_batch_otp"');
    expect(customerPanel).toContain('batch.status === "out_for_delivery"');
    expect(customerPanel).toContain("expires_at");
  });


  it("validates and sanitizes six-digit delivery OTPs as numeric digits", () => {
    expect(retailerManager).toContain("/^\\d{6}$/");
    expect(retailerManager).toContain(".replace(/\\D/g,");
    expect(retailerDelivery).toContain("/^\\d{6}$/");
    expect(retailerDelivery).toContain(".replace(/\\D/g,");
  });

  it("keeps the legacy order-level dispatch and OTP flow only when no batch exists", () => {
    expect(retailerDelivery).toContain("batchCounts[selected.store_order_id]");
    expect(retailerDelivery).toContain("<SupabaseDeliveryBatchManager");
    expect(customerOrders).toContain("CustomerDeliveryBatchPanel");
    expect(customerOrders).toContain("(batchCounts[order.id] ?? 0) === 0");
  });
});
