import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("supplier adjustment note remaining SKU quantity", () => {
  const source = readFileSync("client/src/components/SupplierAdjustmentNotes.tsx", "utf8");

  it("loads invoice item identity for each adjustment line", () => {
    expect(source).toContain("invoice_item_id:string");
    expect(source).toContain("id,adjustment_note_id,invoice_item_id,product_name_snapshot");
  });

  it("reserves quantities from issued and applied notes", () => {
    expect(source).toContain('noteStatusById.get(line.adjustment_note_id)==="issued"');
    expect(source).toContain('noteStatusById.get(line.adjustment_note_id)==="applied"');
    expect(source).toContain("reservedAdjustmentQtyByInvoiceItem.set(line.invoice_item_id");
    expect(source).toContain("Number(line.invoiced_quantity)-Number(reservedAdjustmentQtyByInvoiceItem.get(line.id)||0)");
  });

  it("shows remaining eligible quantity and constrains the adjustment input", () => {
    expect(source).toContain("Previously adjusted");
    expect(source).toContain("Remaining eligible");
    expect(source).toContain('max={key==="qty"?availableAdjustmentQty(line):undefined}');
    expect(source).toContain("x.adjustment_quantity>availableAdjustmentQty(invoiceLines.find(l=>l.id===x.invoice_item_id)!)");
  });

  it("keeps database-side RPC validation in place", () => {
    expect(source).toContain('rpc("create_lokli_supplier_adjustment_note_v2"');
  });
});
