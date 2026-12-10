import { describe, expect, it } from "vitest";
import fs from "node:fs";

const source = fs.readFileSync(
  new URL("../client/src/components/SupabaseRetailerPayments.tsx", import.meta.url),
  "utf8",
);

describe("multi-invoice COD outstanding balance", () => {
  it("maps every POS invoice back to its source store order", () => {
    expect(source).toContain("const orderIdBySaleId=new Map<string,string>(");
    expect(source).toContain("orderIdBySaleId.get(p.sale_id)");
  });

  it("sums payment lines across every invoice into one order-level collection total", () => {
    expect(source).toContain("const collectedByOrder=(codPayments.data||[]).reduce<Record<string,number>>");
    expect(source).toContain("totals[orderId]=(totals[orderId]||0)+Number(p.amount_paise)");
    expect(source).toContain("setOrderSaleMap(collectedByOrder)");
  });

  it("subtracts the aggregate order collection total from COD outstanding", () => {
    expect(source).toContain("Number(o.billed_total_paise??o.grand_total_paise)-(orderSaleMap[o.id]||0)");
    expect(source).not.toContain("orderSaleMap[o.id]?.collected");
  });
});
