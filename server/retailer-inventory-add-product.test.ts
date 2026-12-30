import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("Inventory category-wise retailer product creation", () => {
  const inventory = readFileSync("client/src/components/SupabaseRetailerInventory.tsx", "utf8");
  const workspace = readFileSync("client/src/components/RetailerProductsWorkspace.tsx", "utf8");
  const dialog = readFileSync("client/src/components/AddRetailerStoreProductDialog.tsx", "utf8");
  const migration = readFileSync("supabase/migrations/20261216100000_inventory_category_aware_store_product_creation.sql", "utf8");

  it("keeps product creation and stock entry as separate workspace actions", () => {
    expect(workspace).toContain("onClick={() => setAddProductOpen(true)}");
    expect(workspace).toContain("<AddRetailerStoreProductDialog");
    expect(workspace).toContain("Add product / SKU");
    expect(workspace).toContain("Add stock");
    expect(workspace).toContain('getElementById("record-stock-movement")');
    expect(inventory).not.toContain("setAddProductOpen");
    expect(inventory).not.toContain("<AddRetailerStoreProductDialog");
    expect(inventory).toContain("Record stock movement");
  });

  it("offers taxonomy-driven category and subcategory fields", () => {
    expect(dialog).toContain('from("product_categories")');
    expect(dialog).toContain('eq("is_active", true)');
    expect(dialog).toContain("parentCategories");
    expect(dialog).toContain("subcategories");
    expect(dialog).toContain("p_category_id: selectedCategoryId");
  });

  it("does not require a photo or Lokli master approval and generates a store SKU", () => {
    expect(dialog).toContain("No Lokli approval or photo required");
    expect(migration).toContain("v_sku_code:='STORE-'");
    expect(migration).toContain("owner_store_id");
    expect(migration).toContain("image_path");
  });

  it("persists category, SKU, zero-stock inventory and a non-published offer in one database function", () => {
    expect(migration).toContain("insert into public.products(id,category_id");
    expect(migration).toContain("insert into public.product_skus");
    expect(migration).toContain("insert into public.store_inventory");
    expect(migration).toContain("insert into public.store_product_offers");
    expect(migration).toContain("'draft',false");
    expect(migration).toContain("Choose an active product category");
  });

  it("keeps product creation limited to authorized active retailer stores", () => {
    expect(migration).toContain("Authentication required");
    expect(migration).toContain("o.organization_type='retailer'");
    expect(migration).toContain("private.has_store_role");
    expect(migration).toContain("private.has_org_role");
  });
});
