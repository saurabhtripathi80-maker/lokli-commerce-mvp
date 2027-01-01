import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("retailer inventory batch trace visibility", () => {
  const source = readFileSync(
    "client/src/components/SupabaseRetailerInventory.tsx",
    "utf8",
  );

  it("loads the movement-level untracked remainder from Supabase", () => {
    expect(source).toMatch(/batch_untracked_quantity:number\|null/);
    expect(source).toMatch(/select\("id,sku_id,supplier_organization_id,movement_type,on_hand_delta,reserved_delta,batch_untracked_quantity,reference_type,note,created_at"\)/);
  });

  it("shows tracked and untracked quantities for reconciled negative movements", () => {
    expect(source).toMatch(/Batch trace: \$\{qty\(Math\.max\(0,Math\.abs\(Number\(m\.on_hand_delta\)\)-Number\(m\.batch_untracked_quantity\)\)\)\} tracked/);
    expect(source).toMatch(/\$\{qty\(Number\(m\.batch_untracked_quantity\)\)\} untracked/);
  });

  it("does not label historical movements as fully reconciled when the trace is null", () => {
    expect(source).toMatch(/m\.batch_untracked_quantity===null\?"Batch trace not recorded \(legacy \/ earlier movement\)"/);
  });
});

 
describe("retailer inventory product entry and movement SKU search", () => {
  const source = readFileSync("client/src/components/SupabaseRetailerInventory.tsx", "utf8");

  it("keeps product creation in the Product / Inventory workspace and stock entry independent", () => {
    const workspace = readFileSync("client/src/components/RetailerProductsWorkspace.tsx", "utf8");
    expect(workspace).toMatch(/onClick=\{\(\) => setAddProductOpen\(true\)\}/);
    expect(workspace).toMatch(/<AddRetailerStoreProductDialog/);
    expect(workspace).toMatch(/Add product \/ SKU/);
    expect(workspace).toMatch(/Add stock/);
    expect(workspace).toMatch(/getElementById\("record-stock-movement"\)/);
    expect(source).not.toMatch(/<AddRetailerStoreProductDialog/);
    expect(source).not.toMatch(/setAddProductOpen/);
    expect(source).toMatch(/Record stock movement/);
    expect(source).toMatch(/<RefreshCw/);
  });

  it("searches stock-movement products by title, brand, SKU code, barcode and pack size", () => {
    expect(source).toMatch(/movementSearch\.trim\(\)\.toLocaleLowerCase\("en-IN"\)/);
    expect(source).toMatch(/r\.product\.title,r\.product\.brand_name\?\?"",r\.sku\.sku_code,r\.sku\.barcode\?\?"",r\.sku\.pack_size_label\?\?""/);
    expect(source).toMatch(/aria-label="Search product or SKU for stock movement"/);
    expect(source).toMatch(/aria-label="Select product or SKU for stock movement"/);
  });

  it("keeps stock movements linked to the selected SKU and existing movement RPCs", () => {
    expect(source).toMatch(/p_sku_id:selectedSku/);
    expect(source).toMatch(/record_lokli_inventory_batch_inward_with_cost/);
    expect(source).toMatch(/record_lokli_inventory_movement/);
  });
});
