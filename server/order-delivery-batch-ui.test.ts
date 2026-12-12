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
const batchCancellationMigration = fs.readFileSync(
  new URL("../supabase/migrations/20261210084316_cancel_staged_delivery_batch.sql", import.meta.url),
  "utf8",
);
const customerProofMigration = fs.readFileSync(
  new URL("../supabase/migrations/20261210084222_customer_delivery_proof_metadata.sql", import.meta.url),
  "utf8",
);
const batchTimelineMigration = fs.readFileSync(
  new URL("../supabase/migrations/20261210084535_allow_delivery_batch_timeline_events.sql", import.meta.url),
  "utf8",
);
const failedAttemptMigration = fs.readFileSync(
  new URL("../supabase/migrations/20261210084621_delivery_batch_failed_attempt_recovery.sql", import.meta.url),
  "utf8",
);
const failedAttemptRefreshMigration = fs.readFileSync(
  new URL("../supabase/migrations/20261210084705_refresh_customer_order_after_delivery_failure.sql", import.meta.url),
  "utf8",
);
const batchInventoryCompletionMigration = fs.readFileSync(
  new URL("../supabase/migrations/20261212190000_consume_inventory_after_batch_delivery.sql", import.meta.url),
  "utf8",
);

describe("split delivery batch UI integration", () => {
  it("protects retailer delivery batch state from stale order changes and invalid partial quantity entries", () => {
    expect(retailerManager).toContain("const loadSequence = useRef(0)");
    expect(retailerManager).toContain("const currentScopeRef = useRef(currentScope)");
    expect(retailerManager).toContain("if (scope !== currentScopeRef.current) return;");
    expect(retailerManager).toContain("if (sequence !== loadSequence.current) return;");
    expect(retailerManager).toContain("return () => { loadSequence.current += 1; }");
    expect(retailerManager).toContain("Every entered batch quantity must be a positive number.");
    expect(retailerManager).toContain("setLines([]); setBatches([]); setQuantities({})");
  });

  it("refreshes authoritative batch state after ambiguous create, dispatch, cancel and failed-attempt responses", () => {
    const actionBlocks = [
      retailerManager.slice(retailerManager.indexOf("const create = async"), retailerManager.indexOf("const dispatch = async")),
      retailerManager.slice(retailerManager.indexOf("const dispatch = async"), retailerManager.indexOf("const cancelBatch = async")),
      retailerManager.slice(retailerManager.indexOf("const cancelBatch = async"), retailerManager.indexOf("const failDeliveryAttempt = async")),
      retailerManager.slice(retailerManager.indexOf("const failDeliveryAttempt = async"), retailerManager.indexOf("const selectProof =")),
    ];
    for (const block of actionBlocks) {
      expect(block).toContain("await load(); onRefresh();");
      expect(block).toContain("Refreshing delivery state");
    }
  });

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
    expect(retailerManager).toContain("Never delete proof after an ambiguous response");
    expect(retailerManager).toContain("uploaded proof was retained safely");
    expect(retailerManager).toContain('result?.batch_status !== "delivered"');
    expect(retailerManager).not.toContain('storage.from("delivery-proofs").remove');
  });

  it("shows customer-owned delivery proof using short-lived private signed URLs", () => {
    expect(customerPanel).toContain('createSignedUrl(batch.proof_storage_path as string, 300)');
    expect(customerPanel).toContain("proof_storage_path");
    expect(customerPanel).toContain("View delivery proof photo");
    expect(customerPanel).toContain("recipient_name");
    expect(customerPanel).toContain("delivery_note");
    expect(customerPanel).toContain('target="_blank" rel="noopener noreferrer"');
  });

  it("ignores stale customer delivery batch responses and recovers from proof-loading failures", () => {
    expect(customerPanel).toContain("const loadSequence = useRef(0)");
    expect(customerPanel).toContain("if (sequence !== loadSequence.current) return;");
    expect(customerPanel).toContain("Delivery batches could not be loaded.");
    expect(customerPanel).toContain("onBatchesChange(orderId, 0)");
    expect(customerPanel).toContain("setProofUrls({})");
    expect(customerPanel).toContain("return () => { loadSequence.current += 1; }");
    expect(customerPanel).toContain("if (sequence === loadSequence.current) setBusyId(null);");
  });

  it("allows managers to cancel only staged batches and releases their allocation", () => {
    expect(retailerManager).toContain('rpc("cancel_lokli_order_delivery_batch"');
    expect(retailerManager).toContain('batch.status === "cancelled"');
    expect(batchCancellationMigration).toContain("private.has_store_permission(v_order.store_id,'orders.manage')");
    expect(batchCancellationMigration).toContain("if v_batch.status <> 'staged' then");
    expect(batchCancellationMigration).toContain("set status='cancelled'");
    expect(batchCancellationMigration).toContain("'reallocation_allowed',true");
    expect(batchCancellationMigration).toContain("from public,anon");
  });

  it("returns proof metadata only from the verification row owned by the requesting customer", () => {
    expect(customerProofMigration).toContain("where id=p_store_order_id and customer_id=v_user");
    expect(customerProofMigration).toContain("'proof_storage_path',v.proof_storage_path");
    expect(customerProofMigration).toContain("and v.customer_id=v_user");
    expect(customerProofMigration).toContain("set search_path = ''");
    expect(customerProofMigration).toContain("from public,anon");
  });

  it("allows delivery batch events in the order event ledger and labels them in customer history", () => {
    for (const eventType of [
      "delivery_batch_created",
      "delivery_batch_dispatched",
      "delivery_batch_delivered",
      "delivery_batch_cancelled",
    ]) {
      expect(batchTimelineMigration).toContain(`'${eventType}'`);
    }
    expect(customerOrders).toContain('delivery_batch_created: "Delivery batch created"');
    expect(customerOrders).toContain('delivery_batch_dispatched: "Delivery batch dispatched"');
    expect(customerOrders).toContain('delivery_batch_delivered: "Delivery batch delivered"');
    expect(customerOrders).toContain('delivery_batch_cancelled: "Staged delivery batch cancelled"');
  });

  it("records failed dispatched attempts and releases unfulfilled quantities for reallocation", () => {
    expect(retailerManager).toContain('rpc("fail_lokli_order_delivery_batch"');
    expect(retailerManager).toContain("Record failed delivery attempt");
    expect(failedAttemptMigration).toContain("v_batch.status <> 'out_for_delivery'");
    expect(failedAttemptMigration).toContain("from public.store_order_delivery_batch_verifications v");
    expect(failedAttemptMigration).toContain("set status='failed'");
    expect(failedAttemptMigration).toContain("set status='cancelled'");
    expect(failedAttemptMigration).toContain("'reallocation_allowed',true");
    expect(failedAttemptMigration).toContain("from public,anon");
    expect(customerOrders).toContain('delivery_batch_failed: "Delivery attempt failed; store will arrange another trip"');
  });

  it("emits the canonical delivered event once the final verified batch closes the order so reserved stock is consumed", () => {
    expect(batchInventoryCompletionMigration).toContain("p_otp is null");
    expect(batchInventoryCompletionMigration).toContain("p_otp is null or p_otp !~");
    expect(batchInventoryCompletionMigration).toContain("^[0-9]{6}");
    expect(batchInventoryCompletionMigration).toContain("if v_all_delivered then");
    expect(batchInventoryCompletionMigration).toContain("CREATE OR REPLACE FUNCTION private.guard_lokli_order_delivery_completion()");
    expect(batchInventoryCompletionMigration).toContain("All accepted items must be billed before delivery completion.");
    expect(batchInventoryCompletionMigration).toContain("Only accepted quantities are billable and deliverable.");
    expect(batchInventoryCompletionMigration).not.toContain("sum(oi.unavailable_quantity)");
    expect(batchInventoryCompletionMigration).toContain("v_order.store_id,'delivered'");
    expect(batchInventoryCompletionMigration).toContain("'completion_channel','verified_delivery_batches'");
    expect(batchInventoryCompletionMigration).toContain("revoke all on function public.complete_lokli_delivery_batch_verified");
    expect(batchInventoryCompletionMigration).toContain("grant execute on function public.complete_lokli_delivery_batch_verified");
    expect(batchInventoryCompletionMigration).toContain("end if;");
    expect(batchInventoryCompletionMigration).not.toContain("event_type='delivery_batch_delivered'");
  });

  it("refreshes the customer order subscription after a failed delivery event", () => {
    expect(failedAttemptRefreshMigration).toContain("update public.store_orders");
    expect(failedAttemptRefreshMigration).toContain("set updated_at=pg_catalog.now()");
    expect(failedAttemptRefreshMigration).toContain("where id=v_order.id and store_id=v_order.store_id");
    expect(failedAttemptRefreshMigration).toContain("delivery_batch_failed");
  });

  it("captures optional recipient and handover note within database limits", () => {
    expect(retailerManager).toContain("recipient.length > 120");
    expect(retailerManager).toContain("deliveryNote.length > 500");
    expect(retailerManager).toContain("p_recipient_name: recipient || null");
    expect(retailerManager).toContain("p_note: deliveryNote || null");
  });

  it("guards customer notification and legacy delivery-code actions against stale sessions and malformed OTP responses", () => {
    expect(customerOrders).toContain("const actionSequence = useRef(0)");
    expect(customerOrders).toContain("actionSequence.current += 1");
    expect(customerOrders).toContain("user?.id !== userId");
    expect(customerOrders).toContain('.eq("recipient_user_id", userId)');
    expect(customerOrders).toContain('Notification could not be marked as read.');
    expect(customerOrders).toContain("/^\\d{6}$/");
    expect(customerOrders).toContain("The delivery service returned an invalid verification code.");
  });

  it("keeps the legacy order-level dispatch and OTP flow only when no batch exists", () => {
    expect(retailerDelivery).toContain("batchCounts[selected.store_order_id]");
    expect(retailerDelivery).toContain("<SupabaseDeliveryBatchManager");
    expect(customerOrders).toContain("CustomerDeliveryBatchPanel");
    expect(customerOrders).toContain("(batchCounts[order.id] ?? 0) === 0");
  });
});
 then");
    expect(batchInventoryCompletionMigration).toContain("if v_all_delivered then");
    expect(batchInventoryCompletionMigration).toContain("v_order.store_id,'delivered'");
    expect(batchInventoryCompletionMigration).toContain("'completion_channel','verified_delivery_batches'");
    expect(batchInventoryCompletionMigration).toContain("revoke all on function public.complete_lokli_delivery_batch_verified");
    expect(batchInventoryCompletionMigration).toContain("grant execute on function public.complete_lokli_delivery_batch_verified");
    expect(batchInventoryCompletionMigration).toContain("end if;");
    expect(batchInventoryCompletionMigration).not.toContain("event_type='delivery_batch_delivered'");
  });

  it("refreshes the customer order subscription after a failed delivery event", () => {
    expect(failedAttemptRefreshMigration).toContain("update public.store_orders");
    expect(failedAttemptRefreshMigration).toContain("set updated_at=pg_catalog.now()");
    expect(failedAttemptRefreshMigration).toContain("where id=v_order.id and store_id=v_order.store_id");
    expect(failedAttemptRefreshMigration).toContain("delivery_batch_failed");
  });

  it("captures optional recipient and handover note within database limits", () => {
    expect(retailerManager).toContain("recipient.length > 120");
    expect(retailerManager).toContain("deliveryNote.length > 500");
    expect(retailerManager).toContain("p_recipient_name: recipient || null");
    expect(retailerManager).toContain("p_note: deliveryNote || null");
  });

  it("guards customer notification and legacy delivery-code actions against stale sessions and malformed OTP responses", () => {
    expect(customerOrders).toContain("const actionSequence = useRef(0)");
    expect(customerOrders).toContain("actionSequence.current += 1");
    expect(customerOrders).toContain("user?.id !== userId");
    expect(customerOrders).toContain('.eq("recipient_user_id", userId)');
    expect(customerOrders).toContain('Notification could not be marked as read.');
    expect(customerOrders).toContain("/^\\d{6}$/");
    expect(customerOrders).toContain("The delivery service returned an invalid verification code.");
  });

  it("keeps the legacy order-level dispatch and OTP flow only when no batch exists", () => {
    expect(retailerDelivery).toContain("batchCounts[selected.store_order_id]");
    expect(retailerDelivery).toContain("<SupabaseDeliveryBatchManager");
    expect(customerOrders).toContain("CustomerDeliveryBatchPanel");
    expect(customerOrders).toContain("(batchCounts[order.id] ?? 0) === 0");
  });
});
