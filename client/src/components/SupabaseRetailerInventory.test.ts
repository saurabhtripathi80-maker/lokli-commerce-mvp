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

 
describe("retailer inventory product entry and movement SKU search", () => {
  const source = readFileSync("client/src/components/SupabaseRetailerInventory.tsx", "utf8");
  const requestSource = readFileSync("client/src/components/SupabaseRetailerProductRequest.tsx", "utf8");

  it("provides an Add product / SKU shortcut beside inventory refresh", () => {
    expect(source).toMatch(/href="\/retailer\/catalogue-request" aria-label="Add your product or SKU"/);
    expect(source).toMatch(/Add your product \/ SKU/);
    expect(source).toMatch(/Submit a new product to Lokli catalogue for verification/);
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


  it("submits retailer-created products for master catalogue verification with both package photos", () => {
    expect(requestSource).toMatch(/db\.from\("product_catalog_submissions"\)\.insert/);
    expect(requestSource).toMatch(/front_image_path:frontPath/);
    expect(requestSource).toMatch(/back_image_path:backPath/);
    expect(requestSource).toMatch(/front!==null&&back!==null/);
    expect(requestSource).toMatch(/Submit product for approval/);
  });
