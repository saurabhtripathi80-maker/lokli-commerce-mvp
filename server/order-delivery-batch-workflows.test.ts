import { describe, expect, it } from "vitest";
import fs from "node:fs";

const foundation = fs.readFileSync(
  new URL("../supabase/migrations/20261210024208_order_delivery_batch_foundation.sql", import.meta.url),
  "utf8",
);
const workflow = fs.readFileSync(
  new URL("../supabase/migrations/20261210034356_order_delivery_batch_workflows.sql", import.meta.url),
  "utf8",
);
const otpGuard = fs.readFileSync(
  new URL("../supabase/migrations/20261210034416_delivery_batch_otp_null_guard.sql", import.meta.url),
  "utf8",
);

describe("order delivery batch workflows", () => {
  it("creates batches only for billed accepted order quantities", () => {
    expect(workflow).toContain("v_order.billing_status <> 'billed'");
    expect(workflow).toContain("v_item.fulfilment_status <> 'billed'");
    expect(workflow).toContain("v_allocated + v_qty > v_item.accepted_quantity");
    expect(workflow).toContain("b.status <> 'cancelled'");
  });
  it("restricts batch creation to store order managers and active store delivery members", () => {
    expect(workflow).toContain("private.has_store_permission(v_order.store_id,'orders.manage')");
    expect(workflow).toContain("sm.status='active' and sm.role <> 'viewer'");
  });
  it("requires dispatch from a staged batch and a billed order", () => {
    expect(workflow).toContain("v_batch.status <> 'staged'");
    expect(workflow).toContain("v_order.billing_status <> 'billed'");
    expect(workflow).toContain("set status='out_for_delivery'");
  });
  it("issues a customer-owned, salted and expiring OTP per batch", () => {
    expect(workflow).toContain("so.customer_id=v_user");
    expect(workflow).toContain("extensions.gen_random_bytes(16)");
    expect(workflow).toContain("extensions.digest(v_salt");
    expect(workflow).toContain("pg_catalog.now()+interval '30 minutes'");
    expect(foundation).toContain("unique (batch_id)");
  });
  it("limits OTP attempts and only completes the order after all accepted quantities are delivered", () => {
    expect(workflow).toContain("otp_attempt_count >= 5");
    expect(workflow).toContain("sum(bi.delivered_quantity)");
    expect(workflow).toContain("set fulfilment_status='fulfilled'");
    expect(workflow).toContain("order_fully_delivered',v_all_delivered");
    expect(otpGuard).toContain("p_otp is null or p_otp !~");
  });
  it("keeps privileged RPCs unavailable to anon and public callers", () => {
    expect(workflow).toContain("revoke all on function public.create_lokli_order_delivery_batch");
    expect(workflow).toContain("revoke all on function public.dispatch_lokli_order_delivery_batch");
    expect(workflow).toContain("revoke all on function public.issue_lokli_delivery_batch_otp");
    expect(workflow).toContain("revoke all on function public.complete_lokli_delivery_batch_verified");
    expect(workflow.match(/set search_path to ''/gi)?.length).toBe(4);
  });
});
