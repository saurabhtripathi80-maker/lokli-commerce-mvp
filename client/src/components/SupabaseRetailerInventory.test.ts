import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("retailer inventory batch trace visibility", () => {
  const source = readFileSync(
    "client/src/components/SupabaseRetailerInventory.tsx",
    "utf8",
  );

  it("loads the movement-level untracked remainder from Supabase", () => {
    expect(source).toMatch(/batch_untracked_quantity:number\|null/);
    expect(source).toMatch(/select\("id,sku_id,movement_type,on_hand_delta,reserved_delta,batch_untracked_quantity,reference_type,note,created_at"\)/);
  });

  it("shows tracked and untracked quantities for reconciled negative movements", () => {
    expect(source).toMatch(/Batch trace: \$\{qty\(Math\.max\(0,Math\.abs\(Number\(m\.on_hand_delta\)\)-Number\(m\.batch_untracked_quantity\)\)\)\} tracked/);
    expect(source).toMatch(/\$\{qty\(Number\(m\.batch_untracked_quantity\)\)\} untracked/);
  });

  it("does not label historical movements as fully reconciled when the trace is null", () => {
    expect(source).toMatch(/m\.batch_untracked_quantity===null\?"Batch trace not recorded \(legacy \/ earlier movement\)"/);
  });
});
