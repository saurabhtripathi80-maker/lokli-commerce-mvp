import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("supplier invoice and GRN reconciliation visibility", () => {
  it("loads received and accepted quantities by dispatch item", () => {
    const source = readFileSync("client/src/components/SupplierInvoiceReconciliation.tsx", "utf8");
    expect(source).toContain('from("purchase_goods_receipt_items").select("dispatch_item_id,quantity_received,quantity_accepted,quantity_damaged")');
    expect(source).toContain("const receiptSummaryByDispatchItem=useMemo");
    expect(source).toContain("current.damaged+=Number(line.quantity_damaged||0)");
    expect(source).toContain("receiptSummaryByDispatchItem.get(line.dispatch_item_id)");
    expect(source).toContain("const pendingReceipt=Math.max(0,dispatched-received)");
    expect(source).toContain("Damaged / pending receipt");
  });

  it("shows PO rate, invoice unit rate, rate variance and GRN quantities", () => {
    const source = readFileSync("client/src/components/SupplierInvoiceReconciliation.tsx", "utf8");
    expect(source).toContain("PO rate");
    expect(source).toContain("Invoice unit rate");
    expect(source).toContain("Rate variance");
    expect(source).toContain("GRN received / accepted");
    expect(source).toContain("Taxable value variance against PO rate × invoice quantity");
  });

  it("validates GSTIN, state code, dispatched quantity and tax split before invoice submission", () => {
    const source = readFileSync("client/src/components/SupplierInvoiceReconciliation.tsx", "utf8");
    expect(source).toContain("const gstinPattern=/^\\d{2}[A-Z]{5}\\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]$/");
    expect(source).toContain("x.invoiced_quantity>dispatched");
    expect(source).toContain("x.gst_rate>100");
    expect(source).toContain("x.igst_paise>0&&(x.cgst_paise>0||x.sgst_paise>0)");
    expect(source).toContain("valid 15-character supplier GSTIN");
  });

  it("compares invoice quantity with dispatched and accepted GRN quantities", () => {
    const source = readFileSync("client/src/components/SupplierInvoiceReconciliation.tsx", "utf8");
    expect(source).toContain("const dispatched=Number(dispatchItem?.quantity_dispatched||0)");
    expect(source).toContain("const invoiceOverAccepted=Math.max(0,Number(line.invoiced_quantity||0)-accepted)");
    expect(source).toContain("Dispatched");
    expect(source).toContain("GRN received / accepted");
    expect(source).toContain("Invoice quantity exceeds accepted GRN quantity by");
  });

  it("does not silently rewrite inventory batch cost when invoice variance is reviewed", () => {
    const source = readFileSync("client/src/components/SupplierInvoiceReconciliation.tsx", "utf8");
    expect(source).toContain('rpc("review_lokli_supplier_tax_invoice"');
    expect(source).toContain("Any PO/GRN differences remain visible as variance.");
    expect(source).not.toContain('rpc("update_lokli_inventory_batch_cost"');
  });
});
