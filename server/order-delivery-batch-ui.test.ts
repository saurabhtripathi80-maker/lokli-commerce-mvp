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

  it("uploads optional proof photos to the private store/order/batch path before OTP completion", () => {
    expect(retailerManager).toContain('storage.from("delivery-proofs").upload');
    expect(retailerManager).toContain('${storeId}/${orderId}/${batchId}/');
    expect(retailerManager).toContain("proofMaxBytes = 5 * 1024 * 1024");
    expect(retailerManager).toContain('p_proof_storage_path: proofPath');
    expect(retailerManager).toContain('accept="image/jpeg,image/png,image/webp"');
    expect(retailerManager).toContain('storage.from("delivery-proofs").remove');
  });

  it("shows customer-owned delivery proof using short-lived private signed URLs", () => {
    expect(customerPanel).toContain('createSignedUrl(batch.proof_storage_path as string, 300)');
    expect(customerPanel).toContain("proof_storage_path");
    expect(customerPanel).toContain("View delivery proof photo");
    expect(customerPanel).toContain("recipient_name");
    expect(customerPanel).toContain("delivery_note");
    expect(customerPanel).toContain('target="_blank" rel="noopener noreferrer"');
  });

  it("captures optional recipient and handover note within database limits", () => {
    expect(retailerManager).toContain("recipient.length > 120");
    expect(retailerManager).toContain("deliveryNote.length > 500");
    expect(retailerManager).toContain("p_recipient_name: recipient || null");
    expect(retailerManager).toContain("p_note: deliveryNote || null");
  });

  it("keeps the legacy order-level dispatch and OTP flow only when no batch exists", () => {
    expect(retailerDelivery).toContain("batchCounts[selected.store_order_id]");
    expect(retailerDelivery).toContain("<SupabaseDeliveryBatchManager");
    expect(customerOrders).toContain("CustomerDeliveryBatchPanel");
    expect(customerOrders).toContain("(batchCounts[order.id] ?? 0) === 0");
  });
});
