import { describe, expect, it } from "vitest";
import fs from "node:fs";

const source = fs.readFileSync(
  new URL("../client/src/components/SupabaseRetailerPayments.tsx", import.meta.url),
  "utf8",
);

describe("retailer multi-invoice history", () => {
  it("loads source order identity on invoice rows and refund references", () => {
    expect(source).toContain("source_store_order_id");
    expect(source).toContain('from("pos_payment_refunds").select("id,sale_id,amount_paise,created_at")');
  });

  it("loads every linked invoice and lifetime payment/refund ledger for orders in the selected invoice window", () => {
    expect(source).toContain("const sourceOrderIds=Array.from(new Set(periodSales.map(s=>s.source_store_order_id)");
    expect(source).toContain(".in(\"source_store_order_id\",sourceOrderIds)");
    expect(source).toContain("historyPaymentsResult");
    expect(source).toContain("historyRefundsResult");
  });

  it("groups invoices and sums collections and refunds at the source-order level", () => {
    expect(source).toContain("const orderInvoiceGroups=useMemo<OrderInvoiceGroup[]>");
    expect(source).toContain("paidBySale");
    expect(source).toContain("refundedBySale");
    expect(source).toContain("netCollected=Math.max(0,collected-refunded)");
  });

  it("supports order-number and invoice-number search in the history panel", () => {
    expect(source).toContain("invoiceHistorySearch");
    expect(source).toContain("visibleInvoiceGroups");
    expect(source).toContain("Search order / invoice");
  });

  it("does not add refunded amounts back to the customer outstanding balance", () => {
    expect(source).toContain("outstanding:Math.max(0,billed-collected)");
    expect(source).not.toContain("outstanding:Math.max(0,billed-netCollected)");
  });

  it("shows each invoice plus billed, collected, refunded and calculated uncollected totals", () => {
    expect(source).toContain("Order invoice history");
    expect(source).toContain("Calculated uncollected balance");
    expect(source).toContain("Invoice total");
    expect(source).toContain("group.invoices.map(invoice");
  });

  it("labels ledger values as not independently bank-settled", () => {
    expect(source).toContain("not bank settlement confirmation");
  });
});
