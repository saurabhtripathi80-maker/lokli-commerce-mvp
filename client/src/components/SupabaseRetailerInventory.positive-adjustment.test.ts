import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("positive physical-count adjustment batch provenance", () => {
  const source = readFileSync("client/src/components/SupabaseRetailerInventory.tsx", "utf8");

  it("routes positive adjustments through the batch-backed adjustment RPC", () => {
    expect(source).toMatch(/positiveAdjustment\?await db\.rpc\("record_lokli_inventory_batch_adjustment"/);
  });

  it("requires a batch reference and audit reason for positive adjustments", () => {
    expect(source).toMatch(/positiveAdjustment\)&&!batchNumber\.trim\(\)/);
    expect(source).toMatch(/positiveAdjustment&&note\.trim\(\)\.length<5/);
  });

  it("shows batch, date and cost fields for positive adjustments", () => {
    expect(source).toMatch(/movementType==="adjustment"&&Number\(quantity\)>0/);
    expect(source).toMatch(/Unit purchase cost/);
    expect(source).toMatch(/Expiry \/ best before/);
  });
});
