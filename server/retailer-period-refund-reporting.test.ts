import { describe, expect, it } from "vitest";
import fs from "node:fs";

const reports = fs.readFileSync(new URL("../client/src/components/SupabaseRetailerReports.tsx", import.meta.url), "utf8");
const monthly = fs.readFileSync(new URL("../client/src/components/SupabaseMonthlyReportPacks.tsx", import.meta.url), "utf8");

describe("period sales and refund reporting labels", () => {
  it("shows gross sales and period refunds separately instead of presenting mixed-period subtraction as net sales", () => {
    expect(reports).toContain('["Gross sales",money(summary?.sales?.gross_sales_paise)');
    expect(reports).toContain('["Refunds issued",money(summary?.sales?.refund_paise)');
    expect(reports).not.toContain('["Net sales after refunds"');
  });

  it("shows monthly gross sales and refund issue totals separately with a cross-period note", () => {
    expect(monthly).toContain("Gross sales: {inr(pack.sales?.gross_sales_paise)} · Refunds issued: {inr(pack.sales?.refund_paise)}");
    expect(monthly).toContain("may relate to invoices from an earlier period");
    expect(monthly).not.toContain("Net sales: {inr(pack.sales?.net_after_refunds_paise");
  });
});
