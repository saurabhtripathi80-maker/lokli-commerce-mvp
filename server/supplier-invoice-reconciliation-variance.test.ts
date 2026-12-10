import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("supplier invoice and GRN reconciliation visibility", () => {
  it("loads received and accepted quantities by dispatch item", () => {
    const source = readFileSync("client/src/components/SupplierInvoiceReconciliation.tsx", "utf8");
    expect(source).toContain('from("purchase_goods_receipt_items").select("dispatch_item_id,quantity_received,quantity_accepted")');
    expect(source).toContain("x.dispatch_item_id===line.dispatch_item_id");
    expect(source).toContain("const received=receipt.reduce");
    expect(source).toContain("const accepted=receipt.reduce");
  });

  it("shows PO rate, invoice unit rate, rate variance and GRN quantities", () => {
    const source = readFileSync("client/src/components/SupplierInvoiceReconciliation.tsx", "utf8");
    expect(source).toContain("PO rate");
    expect(source).toContain("Invoice unit rate");
    expect(source).toContain("Rate variance");
    expect(source).toContain("GRN received / accepted");
    expect(source).toContain("Taxable value variance against PO rate × invoice quantity");
  });

  it("does not silently rewrite inventory batch cost when invoice variance is reviewed", () => {
    const source = readFileSync("client/src/components/SupplierInvoiceReconciliation.tsx", "utf8");
    expect(source).toContain('rpc("review_lokli_supplier_tax_invoice"');
    expect(source).toContain("Any PO/GRN differences remain visible as variance.");
    expect(source).not.toContain('rpc("update_lokli_inventory_batch_cost"');
  });
});
