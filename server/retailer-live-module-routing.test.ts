import { describe, expect, it } from "vitest";
import fs from "node:fs";

const app = fs.readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");
const hub = fs.readFileSync(new URL("../client/src/pages/RetailerHub.tsx", import.meta.url), "utf8");
const catalogue = fs.readFileSync(new URL("../client/src/components/SupabaseRetailerCataloguePage.tsx", import.meta.url), "utf8");

describe("Retailer live module routing", () => {
  it("routes Products to the direct store-product workspace and Offers/Brand Discovery to the Supabase catalogue", () => {
    expect(app).toContain('<Route path="/retailer/products" component={() => <RetailerWorkspaceRouteFrame><RetailerProductsWorkspace /></RetailerWorkspaceRouteFrame>} />');
    expect(app).toContain('<Route path="/retailer/promotions" component={() => <RetailerWorkspaceRouteFrame><SupabaseRetailerCataloguePage /></RetailerWorkspaceRouteFrame>} />');
    expect(app).toContain('<Route path="/retailer/brands" component={() => <RetailerWorkspaceRouteFrame><SupabaseRetailerCataloguePage /></RetailerWorkspaceRouteFrame>} />');
    expect(catalogue).toContain('db.rpc("search_lokli_master_catalogue"');
    expect(catalogue).toContain('db.from("store_product_offers")');
  });

  it("opens Offers in the published-offers view instead of the default workspace", () => {
    expect(catalogue).toContain('location.startsWith("/retailer/promotions")');
    expect(catalogue).toContain('offersOnly ? "live" : "all"');
    expect(catalogue).toContain("Manage your live store offers.");
  });

  it("routes Business insights to permission-gated live reports", () => {
    expect(app).toContain('<Route path="/retailer/analytics" component={() => <RetailerHub params={{}} initialView="Reports" />} />');
    expect(hub).toContain('initialView === "Reports" && membership && allowed.includes("Reports")');
    expect(hub).toContain("<SupabaseRetailerReports");
  });

  it("connects every retailer workspace module shortcut that has a live destination", () => {
    for (const route of [
      'item === "Dashboard" ? "/retailer"',
      'item === "Inventory" ? "/retailer/inventory"',
      'item === "Delivery" ? "/retailer/delivery"',
      'item === "Transactions" ? "/retailer/transactions"',
      'item === "Offers" ? "/retailer/promotions"',
      'item === "Business insights" ? "/retailer/analytics"',
      'item === "Products" ? "/retailer/products"',
      'item === "Brand Discovery" ? "/retailer/brands"',
      'item === "Supplier Bulk Deals" ? "/retailer/supplier-group-buying"',
    ]) expect(hub).toContain(route);
  });
});
