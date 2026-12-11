import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("retailer FIFO profitability report loading", () => {
  const source = readFileSync("client/src/components/SupabaseRetailerReports.tsx", "utf8");

  it("requests profitability for the selected store and report date range", () => {
    expect(source).toMatch(/rpc\("get_lokli_store_profitability_report",\{p_store_id:storeId,p_from_date:from,p_to_date:to\}\)/);
  });

  it("surfaces RPC errors instead of silently hiding the profitability panel", () => {
    expect(source).toMatch(/if\(a\.error\)throw a\.error;if\(b\.error\)throw b\.error;if\(c\.error\)throw c\.error/);
    expect(source).toMatch(/setProfitability\(c\.data as Profitability\)/);
  });
  it("discloses that refunds are not netted from the FIFO gross-profit estimate", () => {
    expect(source).toMatch(/Refunds are not deducted from this FIFO gross-profit estimate/);
  });

});
