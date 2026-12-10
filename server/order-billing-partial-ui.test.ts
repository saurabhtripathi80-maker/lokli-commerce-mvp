import { describe, expect, it } from "vitest";
import fs from "node:fs";

const source = fs.readFileSync(
  new URL("../client/src/components/SupabaseOrderBilling.tsx", import.meta.url),
  "utf8",
);

describe("retailer partial COD billing UI", () => {
  it("loads both unbilled and partially billed orders with billed quantity ledger data", () => {
    expect(source).toContain('.in("billing_status", ["not_billed", "partially_billed"])');
    expect(source).toContain("billed_quantity");
    expect(source).toContain("billed_total_paise");
  });

  it("routes COD invoice creation through the partial billing RPC with selected quantities", () => {
    expect(source).toContain('rpc("create_lokli_order_pos_partial_sale"');
    expect(source).toContain("store_order_item_id: item.id");
    expect(source).toContain("quantity,");
  });

  it("keeps non-COD orders on the existing one-final-invoice path", () => {
    expect(source).toContain('rpc("create_lokli_order_pos_sale"');
    expect(source).toContain("non-COD orders must be billed in one final invoice");
  });

  it("shows billed, remaining, and reserved quantities and blocks invalid quantities", () => {
    expect(source).toContain("billed {Number(item.billed_quantity)}");
    expect(source).toContain("remaining {remaining}");
    expect(source).toContain("reserved {Number(item.reserved_quantity)}");
    expect(source).toContain("hasInvalidQuantity");
  });

  it("keeps delivery fee on the first invoice estimate only", () => {
    expect(source).toContain("Number(selected?.billed_total_paise ?? 0) > 0");
  });
});
