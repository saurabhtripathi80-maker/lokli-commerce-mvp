import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("Inventory category-wise retailer product creation", () => {
  const inventory = readFileSync("client/src/components/SupabaseRetailerInventory.tsx", "utf8");
  const dialog = readFileSync("client/src/components/AddRetailerStoreProductDialog.tsx", "utf8");
  const migration = readFileSync("supabase/migrations/20261216100000_inventory_category_aware_store_product_creation.sql", "utf8");

  it("opens the product form directly from the Inventory add button", () => {
    expect(inventory).toContain('onClick={()=>setAddProductOpen(true)}');
    expect(inventory).toContain("<AddRetailerStoreProductDialog");
    expect(inventory).not.toContain('href="/retailer/products" aria-label="Add product or SKU"');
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
