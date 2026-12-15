import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("retailer-owned product entry", () => {
  const source = readFileSync("client/src/components/RetailerProductsWorkspace.tsx", "utf8");
  const app = readFileSync("client/src/App.tsx", "utf8");

  it("routes the inventory Add product shortcut into the direct product-entry workspace", () => {
    expect(app).toContain('path="/retailer/products"');
    expect(app).toContain("<RetailerProductsWorkspace />");
    expect(source).toMatch(/create_retailer_store_product/);
  });

  it("allows master catalogue browsing without an active store or onboarding", () => {
    const catalogue = readFileSync("client/src/components/SupabaseRetailerCataloguePage.tsx", "utf8");
    expect(catalogue).not.toMatch(/if \(!membership\) return/);
    expect(catalogue).toMatch(/storeId: string \| null/);
    expect(catalogue).toMatch(/search_lokli_master_catalogue/);
    expect(source).toMatch(/Browse products without onboarding/);
    expect(catalogue).toMatch(/hasActiveMembership/);
    expect(catalogue).toMatch(/Your account does not have the required owner, admin, manager or stock-manager permission/);
  });

  it("does not require a product photo or Lokli catalogue approval", () => {
    expect(source).toMatch(/Photo optional \(not required\)/);
    expect(source).toMatch(/No Lokli approval/);
    expect(source).not.toMatch(/image_path|file input|type="file"/i);
  });

  it("creates store-owned products with optional metadata and automatic SKU", () => {
    expect(source).toMatch(/p_store_id: membership\.store_id/);
    expect(source).toMatch(/p_title: cleanTitle/);
    expect(source).toMatch(/p_barcode: barcode\.trim\(\) \|\| null/);
    expect(source).toMatch(/p_mrp_paise: Math\.round\(mrpValue \* 100\)/);
    expect(source).toMatch(/setLocation\("\/retailer\/inventory"\)/);
  });

  it("keeps product creation limited to authorized store managers", () => {
    expect(source).toMatch(/owner.*admin.*manager.*stock_manager/);
    expect(source).toMatch(/You do not have permission to add products to this store/);
  });
});
