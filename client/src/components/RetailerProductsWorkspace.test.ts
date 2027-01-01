import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("retailer-owned product entry", () => {
  const source = readFileSync("client/src/components/RetailerProductsWorkspace.tsx", "utf8");
  const dialog = readFileSync("client/src/components/AddRetailerStoreProductDialog.tsx", "utf8");
  const app = readFileSync("client/src/App.tsx", "utf8");

  it("routes the inventory Add product shortcut into the direct product-entry workspace", () => {
    expect(app).toContain('path="/retailer/products"');
    expect(app).toContain("<RetailerProductsWorkspace />");
    expect(source).toContain("<AddRetailerStoreProductDialog");
    expect(dialog).toContain('rpc("create_retailer_store_product"');
  });

  it("allows master catalogue browsing without an active store or onboarding", () => {
    const catalogue = readFileSync("client/src/components/SupabaseRetailerCataloguePage.tsx", "utf8");
    expect(catalogue).not.toMatch(/if \(!membership\) return/);
    expect(catalogue).toMatch(/storeId: string \| null/);
    expect(catalogue).toMatch(/search_lokli_master_catalogue/);
    expect(source).toContain("Product / Inventory");
    expect(source).toContain("<SupabaseRetailerCataloguePage");
    expect(source).toContain("<SupabaseRetailerInventory");
    expect(catalogue).toMatch(/hasActiveMembership/);
    expect(catalogue).toMatch(/Your account does not have the required owner, admin, manager or stock-manager permission/);
  });

  it("does not require a product photo or Lokli catalogue approval", () => {
    expect(dialog).toMatch(/No Lokli approval or photo required/);
    expect(dialog).not.toMatch(/image_path|file input|type="file"/i);
    expect(dialog).toMatch(/Product category \*/);
  });

  it("creates store-owned products with optional metadata and automatic SKU", () => {
    expect(source).toMatch(/storeId=\{membership\.store_id\}/);
    expect(dialog).toMatch(/p_store_id: storeId/);
    expect(dialog).toMatch(/p_title: cleanTitle/);
    expect(dialog).toMatch(/p_barcode: barcode\.trim\(\) \|\| null/);
    expect(dialog).toMatch(/p_mrp_paise: Math\.round\(mrpValue \* 100\)/);
    expect(source).toContain("setRefreshKey(value => value + 1)");
    expect(source).toContain("SupabaseRetailerInventory");
  });

  it("supports an optional store discount while adding a product", () => {
    expect(dialog).toContain("Store discount %");
    expect(dialog).toContain("discountedPricePaise");
    expect(dialog).toContain('rpc("update_retailer_store_product"');
    expect(dialog).toContain("remains a draft until published");
  });

  it("keeps product creation limited to authorized store managers", () => {
    expect(source).toMatch(/owner.*admin.*manager.*stock_manager/);
    expect(source).toMatch(/user && membership && canManage/);
    expect(dialog).toMatch(/disabled=\{saving \|\| !title\.trim\(\) \|\| !selectedCategoryId\}/);
  });
});

describe("retailer product correction", () => {
  const inventory = readFileSync("client/src/components/SupabaseRetailerInventory.tsx", "utf8");
  const editor = readFileSync("client/src/components/EditRetailerStoreProductDialog.tsx", "utf8");
  const migration = readFileSync("supabase/migrations/20261221170000_retailer_edit_store_product_sku.sql", "utf8");

  it("shows an Edit action for every manageable store SKU", () => {
    expect(inventory).toContain('setEditRow(r);setEditOpen(true)');
    expect(inventory).toContain("<EditRetailerStoreProductDialog");
    expect(inventory).toContain('aria-label={"Edit "+r.product.title}');
  });

  it("lets a retailer correct product, SKU tax/barcode and store selling price", () => {
    for (const field of ["p_title", "p_brand_name", "p_pack_size_label", "p_barcode", "p_mrp_paise", "p_gst_rate", "p_hsn_code", "p_selling_price_paise"]) {
      expect(editor).toContain(field);
    }
    expect(editor).toContain('rpc("update_retailer_store_product"');
    expect(editor).toContain("It remains unavailable to customers until a selling price is set.");
  });

  it("lets retailers adjust discount through Edit and shows the real discounted price to customers", () => {
    const marketplace = readFileSync("client/src/components/NativeMarketplaceSection.tsx", "utf8");
    expect(editor).toContain("Store discount %");
    expect(editor).toContain("(Number(mrp)-Number(price))/Number(mrp)");
    expect(marketplace).toContain("{discount}% OFF");
    expect(marketplace).toContain("money(product.selling_price_paise)");
    expect(marketplace).toContain("money(product.mrp_paise)");
  });

  it("scopes edits to an authorized store-owned SKU and blocks zero-price publication", () => {
    expect(migration).toContain("private.has_store_permission(p_store_id, 'offers.manage')");
    expect(migration).toContain("p.owner_store_id = p_store_id");
    expect(migration).toContain("available_for_sale = case when p_selling_price_paise = 0 then false");
    expect(migration).toContain("to authenticated");
    expect(migration).toContain("from public, anon");
  });
});
