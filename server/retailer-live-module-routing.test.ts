import { describe, expect, it } from "vitest";
import fs from "node:fs";

const app = fs.readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");
const hub = fs.readFileSync(new URL("../client/src/pages/RetailerHub.tsx", import.meta.url), "utf8");
const products = fs.readFileSync(new URL("../client/src/components/RetailerProductsWorkspace.tsx", import.meta.url), "utf8");
const productDialog = fs.readFileSync(new URL("../client/src/components/AddRetailerStoreProductDialog.tsx", import.meta.url), "utf8");
const offers = fs.readFileSync(new URL("../client/src/components/SupabaseRetailerOffers.tsx", import.meta.url), "utf8");
const catalogue = fs.readFileSync(new URL("../client/src/components/SupabaseRetailerCataloguePage.tsx", import.meta.url), "utf8");

describe("Retailer live module routing", () => {
  it("routes Products to the direct store-product workspace and Brand Discovery to the Supabase catalogue", () => {
    expect(app).toContain('<Route path="/retailer/products" component={() => <RetailerWorkspaceRouteFrame><RetailerProductsWorkspace /></RetailerWorkspaceRouteFrame>} />');
    expect(app).toContain('<Route path="/retailer/brands" component={() => <RetailerWorkspaceRouteFrame><SupabaseRetailerCataloguePage /></RetailerWorkspaceRouteFrame>} />');
    expect(products).toContain("resolveRetailerWorkspaceAccess(authorization)");
    expect(catalogue).toContain('db.rpc("search_lokli_master_catalogue"');
  });

  it("uses one category-required product creation flow from the retailer Products workspace", () => {
    expect(products).toContain("<AddRetailerStoreProductDialog");
    expect(products).not.toContain('rpc("create_retailer_store_product"');
    expect(productDialog).toContain("Product category *");
    expect(productDialog).toContain("p_category_id: selectedCategoryId");
    expect(productDialog).toContain("No Lokli approval or photo required.");
  });

  it("routes Offers to the live store-specific offer and selling-price workspace", () => {
    expect(app).toContain('<Route path="/retailer/promotions" component={() => <RetailerHub params={{}} initialView="Offers" />} />');
    expect(hub).toContain('initialView === "Offers" && membership && allowed.includes("Offers")');
    expect(hub).toContain("<SupabaseRetailerOffers");
    expect(hub).toContain("canPublish={canPublishOffers}");
    expect(offers).toContain('db.from("product_skus")');
    expect(offers).toContain('db.from("store_product_offers")');
  });

  it("routes Business insights to permission-gated live reports", () => {
    expect(app).toContain('<Route path="/retailer/analytics" component={() => <RetailerHub params={{}} initialView="Business insights" />} />');
    expect(hub).toContain('initialView === "Business insights" && membership && allowed.includes("Business insights")');
    expect(hub).toContain("<SupabaseRetailerReports");
  });

  it("keeps offer publishing gated to an active retailer organization and store", () => {
    expect(hub).toContain('const canPublishOffers = Boolean(activeStoreMembership?.store?.[0]?.status === "active" && authorization?.organizationMemberships.some(m => m.organization_id === activeStoreMembership.organization_id && m.status === "active" && m.organization.some(o => o.organization_type === "retailer" && o.status === "active")))' );
    expect(offers).toContain('status:publish?"published":"draft"');
    expect(offers).toContain('if(publish&&!canPublish)');
  });

  it("connects every retailer workspace module shortcut that has a live destination", () => {
    for (const route of [
      'item === "Dashboard" ? "/retailer"',
      'item === "Product / Inventory" ? "/retailer/products"',
      'item === "Delivery" ? "/retailer/delivery"',
      'item === "Transactions" ? "/retailer/transactions"',
      'item === "Offers" ? "/retailer/promotions"',
      'item === "Business insights" ? "/retailer/analytics"',
      'item === "Supplier Offers" ? "/retailer/supplier-offers"',
      'item === "Brand Discovery" ? "/retailer/brands"',
      'item === "Manufacturer Bulk Offers" ? "/retailer/manufacturer-bulk-offers"',
    ]) expect(hub).toContain(route);
  });
});
