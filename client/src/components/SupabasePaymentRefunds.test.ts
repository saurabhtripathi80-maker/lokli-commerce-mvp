import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("retailer refund register completeness", () => {
  const source = readFileSync("client/src/components/SupabasePaymentRefunds.tsx", "utf8");

  it("loads all refund rows for the listed payments in deterministic pages", () => {
    expect(source).toMatch(/\.in\("payment_id",paymentIds\)/);
    expect(source).toMatch(/\.order\("created_at",\{ascending:true\}\)\.order\("id",\{ascending:true\}\)/);
    expect(source).toMatch(/\.range\(offset,offset\+pageSize-1\)/);
    expect(source).toMatch(/if\(rows\.length<pageSize\)break/);
  });

  it("calculates remaining refundable amounts from the complete fetched history, not the recent-200 display list", () => {
    expect(source).toMatch(/setRefundTotals\(totals\)/);
    expect(source).toMatch(/const refundedByPayment=refundTotals/);
    expect(source).toMatch(/Latest 200 records shown/);
  });

  it("keeps all refund aggregation scoped to the active store", () => {
    expect(source).toMatch(/\.eq\("store_id",storeId\)\.in\("payment_id",paymentIds\)/);
  });
});
